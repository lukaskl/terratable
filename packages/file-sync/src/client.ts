import type { FileChangedEvent } from "./types.js";

export type { FileChangedEvent };

type FileChangedCallback = (event: FileChangedEvent) => void;

/**
 * Subscribe to file-change events pushed from the dev server over Vite's
 * built-in WebSocket (HMR channel).
 * Returns an unsubscribe function.
 */
export function subscribeToFileChanges(callback: FileChangedCallback): () => void {
  // Double-cast required because TypeScript's ImportMeta doesn't index by string;
  // in practice import.meta.hot is always present in Vite dev builds.
  const hot = (import.meta as unknown as Record<string, unknown>).hot as
    | { on: (event: string, cb: (data: unknown) => void) => void; off: (event: string, cb: (data: unknown) => void) => void }
    | undefined;

  if (!hot) {
    console.warn("[file-sync] import.meta.hot not available — live sync disabled");
    return () => {};
  }

  const handler = (data: unknown) => callback(data as FileChangedEvent);
  hot.on("file:changed", handler);
  return () => hot.off("file:changed", handler);
}

/**
 * Ask the server to push the current on-disk content of a file via the
 * "file:changed" WebSocket event. The response arrives through the normal
 * subscribeToFileChanges listener — no separate promise needed.
 *
 * Call this after setting up the subscription so the response is captured.
 * Uses WebSocket instead of HTTP to avoid Vite's SPA-fallback intercepting
 * plain GET requests and returning index.html.
 */
export function requestFile(relPath: string): void {
  const hot = (import.meta as unknown as Record<string, unknown>).hot as
    | { send: (event: string, data: unknown) => void }
    | undefined;
  if (!hot) {
    console.warn("[file-sync] import.meta.hot not available — cannot request file");
    return;
  }
  hot.send("file:request", { path: relPath });
}

/**
 * Write `content` to a file on disk via the dev server's save endpoint.
 *
 * `filePath` must be RELATIVE to the tableDir (e.g. "data.jsonc").
 * The sync engine treats content as an opaque string — no JSON parsing.
 */
export async function saveFile(filePath: string, content: string): Promise<void> {
  const res = await fetch("/api/save", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ path: filePath, content }),
  });
  if (!res.ok) {
    throw new Error(`[file-sync] save failed (${res.status}): ${await res.text()}`);
  }
}

/**
 * Resolve an image value to a URL the browser can load.
 * Remote URLs pass through unchanged; relative paths (e.g. "assets/foo.jpg")
 * are served through the static asset route at /table-assets/*.
 */
export function resolveImageUrl(value: string): string {
  if (!value) return "";
  if (value.startsWith("http://") || value.startsWith("https://")) return value;
  return `/table-assets/${value.replace(/^\.?\//, "")}`;
}
