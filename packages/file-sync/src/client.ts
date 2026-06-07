import type { FileChangedEvent } from "./types.js";

export type { FileChangedEvent };

type FileChangedCallback = (event: FileChangedEvent) => void;

/**
 * Subscribe to file-change events pushed from the dev server over Vite's
 * built-in WebSocket (HMR channel).
 *
 * Returns an unsubscribe function.
 */
export function subscribeToFileChanges(
  callback: FileChangedCallback
): () => void {
  if (typeof window === "undefined") return () => {};

  // Vite exposes `import.meta.hot` in the browser during dev.
  // We access it via the global to avoid TypeScript complaints in library code.
  const hot = (import.meta as Record<string, unknown>).hot as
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
 * Write `content` to `filePath` on disk via the dev server's save endpoint.
 * The engine treats content as an opaque string — no JSON parsing here.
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
 * Resolve an image value from a table row to a URL the browser can load.
 *
 * - Remote URLs (`https://…`) are returned as-is.
 * - Relative paths (e.g. `assets/foo.jpg`) are served by the static asset
 *   route mounted at /table-assets/.
 */
export function resolveImageUrl(value: string): string {
  if (!value) return "";
  if (value.startsWith("http://") || value.startsWith("https://")) return value;
  // Strip leading "./" if present
  const relative = value.replace(/^\.\//, "");
  return `/table-assets/${relative}`;
}
