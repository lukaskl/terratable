# terratable — Build Progress

## Status: M4 complete ✓ — Ready for M5 (AG Grid)

---

## Completed milestones

### M0 — Workspace scaffold ✓
- `pnpm-workspace.yaml`, root `package.json` (node ≥26, root scripts, packageManager pnpm@11.5.2)
- `.nvmrc` (26), `tsconfig.base.json` (strict, moduleResolution: bundler), `.gitignore`, `README.md`, `terratable.md`

### M1 — Shared file-sync package ✓ (`packages/file-sync`)
Schema-agnostic two-way file⇄browser bridge. Key design decisions and gotchas resolved:

- **Transport**: Vite's built-in WebSocket (`server.ws`) for both directions
- **Paths on the wire**: relative to `tableDir` (e.g. `"data.jsonc"`), never absolute — avoids macOS path-normalisation mismatches in the echo guard
- **Echo guard**: timestamp-based (`recentWrites` map, relative-path keys, 500ms window) + client-side content-equality guard as a second layer
- **`handleHotUpdate` hook**: returns `[]` for all files inside `tableDir` — this is critical. Without it Vite detects `data.jsonc` changing and triggers a full page reload, reverting all edits
- **`config()` hook**: injects `awaitWriteFinish: { stabilityThreshold: 200 }` into Vite's chokidar config
- **Initial data pull**: browser sends `"file:request"` WS custom event on mount; server replies with `"file:changed"` to that specific client. HTTP fetch was tried first but Vite's SPA fallback intercepted every GET and returned `index.html`
- **Static asset route**: `/table-assets/*` → `tableDir/assets/*` (read-only, for local image files)
- **Save endpoint**: `POST /api/save { path: relPath, content }` — writes bytes as-is, no JSON interpretation

Exports: `./plugin` (Vite plugin), `./client` (browser utilities), `./types`

### M2 — Sample dataset ✓
- `coffee-machines.table/schema.jsonc` + `data.jsonc` (30 rows)
- All column types covered: `text`, `image`, `number`, `enum`, `rating`, `tags`, `markdown`, `url`
- Mix of remote Unsplash URLs and local `assets/*.jpg` paths
- JSONC comments inline to verify comment-preservation on write
- Copied to all three app directories (`apps/glide`, `apps/revogrid`, `apps/ag-grid`)

### M3 — Glide Data Grid prototype ✓ (`apps/glide`, port 5173)
Working features:
- All 30 rows rendered with correct per-type cells: image thumbnails, star ratings, markdown (stripped for display), formatted numbers with unit, tags as bubble chips, URL cells
- Column reorder (drag) and resize — built-in
- Multi-select rows, cells, columns — built-in
- Keyboard search (Ctrl/Cmd+F) — built-in
- Inline editing: double-click opens overlay editor; text, number, URL, rating, enum cells all editable; saves to `data.jsonc` with surgical JSONC writes (comments and formatting preserved)
- Two-way live sync: edit on disk → browser updates without page reload; edit in browser → `data.jsonc` updated on disk immediately; page refresh shows current data
- Header bar with library name + live/offline sync indicator

Gaps (no built-in support — per §3 "lean on built-ins" policy, not hand-built):
- **Sorting**: not built into Glide Data Grid — record as gap in FINDINGS.md
- **Filtering**: not built into Glide Data Grid — record as gap in FINDINGS.md
- **Tags (`BubbleCell`) editing**: no built-in overlay editor in Glide v6 — read-only display
- **Add/delete rows**: not attempted this phase

Notable bugs fixed during development:
- Portal div required in `index.html` (`<div id="portal" />`) for overlay editor
- `handleHotUpdate` was the root cause of the blink+revert sync bug
- Initial data must be fetched via WS (not HTTP) to avoid Vite's SPA fallback
- `__INITIAL_DATA__` (baked at server start) must not be used as initial state — start with `[]` and let the WS pull populate it

### M4 — RevoGrid prototype ✓ (`apps/revogrid`, port 5174)
Package: `@revolist/react-datagrid@4.23.13`

Working features:
- All 30 rows rendered with rich HTML cell templates: image thumbnails, star ratings, rendered markdown (real HTML via `innerHTML`), formatted numbers, enum chips with colour coding, tags chips, URL anchor links
- Column sort (click header) — built-in
- Column filter row (string filter for text/enum/tags/url, number filter for price) — built-in
- Column resize (drag column border) — built-in via `resize={true}`
- Column reorder (drag column header) — built-in via `canMoveColumns={true}`
- Row number gutter via `rowHeaders={true}`
- Inline editing: double-click opens editor; saves to `data.jsonc` with surgical JSONC writes (comments and formatting preserved)
- Two-way live sync: same pattern as Glide — WS pull on mount, `onAfteredit` for browser→disk, content-equality echo guard
- Header bar with library name + live/offline sync indicator

Key RevoGrid API notes (for reference):
- React event is `onAfteredit` (all lowercase), NOT `onAfterEdit`
- Event type: `RevoGridCustomEvent<AfterEditEvent>` where `AfterEditEvent = BeforeRangeSaveDataDetails | BeforeSaveDataDetails`
- Single-cell edit narrows to `BeforeSaveDataDetails` which has `prop`, `rowIndex`, `val`, `model`
- Grid-level filter: `filter={true}` (boolean); column-level filter: `filter: 'rgString' | 'rgNumber' | false`
- Column reorder: `canMoveColumns={true}` (NOT `columnReorder`)
- `h()` overload for array children: `h(sel, data, Array<VNode>)` — do NOT spread

Gaps (no built-in support — per §3 "lean on built-ins" policy, not hand-built):
- **Tags editing**: no built-in array editor — read-only display; note as gap in FINDINGS.md
- **Image editing**: read-only display; note as gap
- **Add/delete rows**: not attempted this phase

---

## Next up: M5 — AG Grid Community prototype (`apps/ag-grid`, port 5175)

Per the spec (§8):
- colDefs from schema, `cellRenderer`s for image/tags/markdown/rating/url
- Floating filters + sort — built-in Community feature
- Column resize and reorder — built-in Community feature
- Sync wired (same file-sync package)
- Header bar with sync indicator
- Document Enterprise gaps (range selection, advanced filter, Excel copy/paste, charts, pivot)

File-sync integration notes to carry forward:
- Same `fileSync({ tableDir })` plugin pattern in `vite.config.ts`
- Same `requestFile` + `subscribeToFileChanges` pattern
- Keep `rows` initial state as `[]` — populate via WS pull on mount
- Keep `rawDataRef.current` as `""` initially

---

## Repo layout (current)

```
terratable-2/
├─ packages/file-sync/     # shared sync bridge (complete)
└─ apps/
   ├─ glide/               # ✓ M3 done — port 5173
   ├─ revogrid/            # ✓ M4 done — port 5174
   └─ ag-grid/             # ← next — port 5175
```

Run: `pnpm dev:glide` / `pnpm dev:revogrid` / `pnpm dev:aggrid`
