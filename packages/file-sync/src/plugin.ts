import { readFileSync, writeFileSync } from "node:fs";
import { createReadStream, statSync } from "node:fs";
import * as path from "node:path";
import type { Plugin, ViteDevServer } from "vite";
import type { FileSyncOptions, FileSaveRequest } from "./types.js";

const ECHO_GUARD_MS = 500;

/** How long (ms) after our own write to suppress the watcher echo. */
const recentWrites = new Map<string, number>();

function isRecentOwnWrite(filePath: string): boolean {
  const ts = recentWrites.get(filePath) ?? 0;
  return Date.now() - ts < ECHO_GUARD_MS;
}

function getMimeType(filePath: string): string {
  const ext = path.extname(filePath).toLowerCase();
  const mimeMap: Record<string, string> = {
    ".jpg": "image/jpeg",
    ".jpeg": "image/jpeg",
    ".png": "image/png",
    ".gif": "image/gif",
    ".webp": "image/webp",
    ".svg": "image/svg+xml",
    ".avif": "image/avif",
  };
  return mimeMap[ext] ?? "application/octet-stream";
}

function collectBody(req: import("node:http").IncomingMessage): Promise<string> {
  return new Promise((resolve, reject) => {
    let body = "";
    req.on("data", (chunk: Buffer) => (body += chunk.toString()));
    req.on("end", () => resolve(body));
    req.on("error", reject);
  });
}

function configureServer(tableDir: string) {
  return (server: ViteDevServer) => {
    // ── browser → disk ──────────────────────────────────────────────────────
    server.middlewares.use("/api/save", async (req, res, next) => {
      if (req.method !== "POST" && req.method !== "PUT") {
        res.statusCode = 405;
        res.end("Method Not Allowed");
        return;
      }

      try {
        const body = await collectBody(req);
        const { path: filePath, content } = JSON.parse(body) as FileSaveRequest;

        // Security: only allow writes inside tableDir
        const resolved = path.resolve(filePath);
        if (!resolved.startsWith(path.resolve(tableDir))) {
          res.statusCode = 403;
          res.end("Forbidden");
          return;
        }

        recentWrites.set(resolved, Date.now());
        writeFileSync(resolved, content, "utf8");
        res.statusCode = 200;
        res.end("ok");
      } catch (err) {
        console.error("[file-sync] save error:", err);
        res.statusCode = 500;
        res.end("Internal Server Error");
      }
    });

    // ── static asset route: /table-assets/<relative> → tableDir/<relative> ─
    server.middlewares.use("/table-assets", (req, res, next) => {
      if (!req.url) return next();

      const relative = decodeURIComponent(req.url.replace(/^\//, ""));
      const filePath = path.join(tableDir, relative);
      const resolved = path.resolve(filePath);

      // Scope to tableDir only
      if (!resolved.startsWith(path.resolve(tableDir))) {
        res.statusCode = 403;
        res.end("Forbidden");
        return;
      }

      try {
        const stat = statSync(resolved);
        if (!stat.isFile()) return next();

        res.setHeader("Content-Type", getMimeType(resolved));
        res.setHeader("Content-Length", stat.size);
        createReadStream(resolved).pipe(res);
      } catch {
        next();
      }
    });

    // ── disk → browser (WebSocket push) ─────────────────────────────────────
    // Vite's watcher is chokidar — configure awaitWriteFinish via the root config.
    // We add the tableDir glob here so Vite watches it in addition to source files.
    server.watcher.add(path.join(tableDir, "**", "*"));

    server.watcher.on("change", (changedPath) => {
      if (isRecentOwnWrite(changedPath)) return; // echo guard

      let content: string;
      try {
        content = readFileSync(changedPath, "utf8");
      } catch {
        return; // file might have been deleted mid-read; ignore
      }

      server.ws.send({
        type: "custom",
        event: "file:changed",
        data: { path: changedPath, content },
      });
    });
  };
}

/**
 * fileSync — schema-agnostic two-way file⇄browser bridge.
 *
 * Responsibilities:
 *  1. disk → browser: push `file:changed` events over Vite's WebSocket
 *  2. browser → disk: accept POST /api/save { path, content }
 *  3. static assets: serve files from tableDir under /table-assets/*
 */
export function fileSync(options: FileSyncOptions): Plugin {
  return {
    name: "file-sync",
    configureServer: configureServer(options.tableDir),
  };
}
