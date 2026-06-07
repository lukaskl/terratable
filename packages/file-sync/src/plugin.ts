import { createReadStream, existsSync, readFileSync, writeFileSync } from "node:fs";
import * as path from "node:path";
import type { Plugin, ViteDevServer } from "vite";
import type { FileSyncOptions } from "./types.js";

const ECHO_GUARD_MS = 500;
const MIME_TYPES: Record<string, string> = {
  ".jpg": "image/jpeg",
  ".jpeg": "image/jpeg",
  ".png": "image/png",
  ".gif": "image/gif",
  ".webp": "image/webp",
  ".avif": "image/avif",
  ".svg": "image/svg+xml",
};

/**
 * Convert an absolute path to a POSIX-style relative path from tableDir.
 * Used consistently as the key in recentWrites so save-handler and
 * watcher-handler always agree on the same string.
 */
function toRelative(absPath: string, tableDir: string): string {
  return path.relative(tableDir, absPath).split(path.sep).join("/");
}

function isUnderGit(rel: string) {
  return rel === ".git" || rel.startsWith(".git/");
}

function isUnderAssets(rel: string) {
  return rel === "assets" || rel.startsWith("assets/");
}

function collectBody(req: import("node:http").IncomingMessage): Promise<string> {
  return new Promise((resolve, reject) => {
    let body = "";
    req.on("data", (chunk: Buffer) => (body += chunk.toString()));
    req.on("end", () => resolve(body));
    req.on("error", reject);
  });
}

/**
 * fileSync — schema-agnostic two-way file⇄browser bridge.
 *
 * Paths on the wire are RELATIVE to tableDir (e.g. "data.jsonc"), not
 * absolute. The server resolves them; the browser never needs to know the
 * absolute filesystem path.
 */
export function fileSync(options: FileSyncOptions): Plugin {
  const tableDir = path.resolve(options.tableDir);

  // Relative-path → timestamp of our own most recent write (echo-loop guard).
  const recentWrites = new Map<string, number>();

  let sendWs: ((rel: string, content: string) => void) | null = null;

  function isRecentOwnWrite(rel: string): boolean {
    return Date.now() - (recentWrites.get(rel) ?? 0) < ECHO_GUARD_MS;
  }

  function broadcastChange(absPath: string) {
    const rel = toRelative(absPath, tableDir);
    if (isUnderGit(rel) || isUnderAssets(rel)) return;
    if (isRecentOwnWrite(rel)) return; // suppress echo from our own writes

    let content: string;
    try {
      content = readFileSync(absPath, "utf8");
    } catch {
      return; // raced with a delete or rename — ignore
    }

    sendWs?.(rel, content);
  }

  return {
    name: "file-sync",

    // Merge watcher options into Vite's chokidar config so every app
    // automatically gets awaitWriteFinish (Instructions.md §7 "atomic writes").
    config() {
      return {
        server: {
          watch: {
            ignored: ["**/.git/**"],
            awaitWriteFinish: { stabilityThreshold: 200, pollInterval: 50 },
          },
        },
      };
    },

    // ── CRITICAL: intercept Vite's own HMR handler for table files ──────────
    // Without this, Vite sees data.jsonc change → can't HMR it (not in module
    // graph) → triggers a FULL PAGE RELOAD, reverting __INITIAL_DATA__.
    // Returning [] tells Vite "no modules to update" → no reload, no HMR.
    // Our own server.watcher listener handles broadcasting to the browser.
    handleHotUpdate({ file }) {
      if (file.startsWith(tableDir + path.sep) || file === tableDir) {
        return []; // handled by our own file:changed WS event
      }
    },

    configureServer(server: ViteDevServer) {
      sendWs = (rel, content) =>
        server.ws.send({ type: "custom", event: "file:changed", data: { path: rel, content } });

      // Watch tableDir for disk → browser push
      server.watcher.add(tableDir);
      server.watcher.on("change", broadcastChange);
      server.watcher.on("add", broadcastChange);

      // ── disk → browser (on-demand pull via WebSocket) ────────────────────
      // Browser sends "file:request" { path: relPath }; server responds with
      // "file:changed" to that specific client only.
      // This avoids Vite's SPA-fallback intercepting a plain HTTP GET request.
      server.ws.on("file:request", (data: unknown, client) => {
        const relPath = (data as { path?: string })?.path;
        if (!relPath || isUnderGit(relPath) || isUnderAssets(relPath)) return;
        const abs = path.resolve(tableDir, relPath);
        if (!abs.startsWith(tableDir + path.sep) && abs !== tableDir) return;
        try {
          const content = readFileSync(abs, "utf8");
          client.send({ type: "custom", event: "file:changed", data: { path: relPath, content } });
        } catch { /* file not found — ignore */ }
      });

      // ── browser → disk ────────────────────────────────────────────────────
      // Expects { path: relPath, content: string } where relPath is relative to tableDir
      server.middlewares.use("/api/save", async (req, res) => {
        if (req.method !== "POST" && req.method !== "PUT") {
          res.statusCode = 405;
          res.end("Method Not Allowed");
          return;
        }
        try {
          const body = await collectBody(req);
          const { path: relPath, content } = JSON.parse(body) as { path: string; content: string };

          if (!relPath || typeof content !== "string") {
            res.statusCode = 400;
            res.end("Expected { path: string, content: string }");
            return;
          }
          if (isUnderAssets(relPath) || isUnderGit(relPath)) {
            res.statusCode = 403;
            res.end("Forbidden");
            return;
          }

          const abs = path.resolve(tableDir, relPath);
          // Prevent path traversal
          if (!abs.startsWith(tableDir + path.sep) && abs !== tableDir) {
            res.statusCode = 400;
            res.end("Path escapes table directory");
            return;
          }

          // Stamp echo guard BEFORE writing so the watcher event is suppressed
          recentWrites.set(relPath, Date.now());
          writeFileSync(abs, content, "utf8");
          res.statusCode = 200;
          res.end("ok");
        } catch (err) {
          console.error("[file-sync] save error:", err);
          res.statusCode = 500;
          res.end("Internal Server Error");
        }
      });

      // ── static asset route ────────────────────────────────────────────────
      // Serves files from tableDir/assets/* under /table-assets/*
      server.middlewares.use("/table-assets", (req, res, next) => {
        if (!req.url) return next();
        const relative = decodeURIComponent(req.url.replace(/^\//, ""));
        const abs = path.resolve(tableDir, "assets", relative);
        if (!abs.startsWith(path.join(tableDir, "assets") + path.sep)) {
          res.statusCode = 403;
          res.end("Forbidden");
          return;
        }
        if (!existsSync(abs)) return next();
        res.setHeader("Content-Type", MIME_TYPES[path.extname(abs).toLowerCase()] ?? "application/octet-stream");
        res.setHeader("Cache-Control", "no-cache");
        createReadStream(abs).pipe(res);
      });
    },
  };
}
