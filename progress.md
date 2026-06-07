# terratable — Build Progress

## Status: M5 complete ✓ — RevoGrid selected as interim winner — Feature development next

---

## Completed milestones

### M0 — Workspace scaffold ✓

- `pnpm-workspace.yaml`, root `package.json` (node ≥26, root scripts, packageManager pnpm@11.5.2)
- `.nvmrc` (26), `tsconfig.base.json` (strict, moduleResolution: bundler), `.gitignore`, `README.md`, `terratable.md`

### M1 — Shared file-sync package ✓ (`packages/file-sync`)

Schema-agnostic two-way file⇄browser bridge. Key design decisions and gotchas resolved:

- **Transport**: Vite's built-in WebSocket (`server.ws`) for both directions
- **Paths on the wire**: relative to `tableDir` (e.g. `"data.jsonc"`), never absolute — avoids macOS path-normalisation mismatches in the echo guard
- **Echo guard**: timestamp-based (`recentWrites` map, relative-path keys, 500ms window) + client-side content-equality guard as a second layer. ⚠️ _Known fragility (§7):_ the 500 ms window can be fooled by two edits inside it, and can wrongly suppress a legitimate external edit landing in that window. No library needed — a server-side content-hash comparison (mirroring the client-side content-equality check already in `RevoTable.tsx`) would be more robust and essentially free. Revisit before adding more writers/features.
- **`handleHotUpdate` hook**: returns `[]` for all files inside `tableDir` — this is critical. Without it Vite detects `data.jsonc` changing and triggers a full page reload, reverting all edits
- **`config()` hook**: injects `awaitWriteFinish: { stabilityThreshold: 200 }` into Vite's chokidar config
- **Initial data pull**: browser sends `"file:request"` WS custom event on mount; server replies with `"file:changed"` to that specific client. HTTP fetch was tried first but Vite's SPA fallback intercepted every GET and returned `index.html`
- **Static asset route**: `/table-assets/*` → `tableDir/assets/*` (read-only, for local image files). Served by [`sirv`](https://github.com/lukeed/sirv) (`dev: true`) — handles MIME detection, ETag, range requests, and path-traversal protection. Replaced an earlier hand-rolled MIME map + `createReadStream` server (code-review cleanup). **Requires `pnpm install`** to pull the new `sirv` dependency in `packages/file-sync`.
- **Save endpoint**: `POST /api/save { path: relPath, content }` — writes bytes as-is, no JSON interpretation. _Cleanup candidate:_ the manual request-chunk concatenation (`collectBody`) is exactly what [`raw-body`](https://github.com/stream-utils/raw-body) handles (size limits, encoding, error handling) — worth swapping if/when this endpoint gets hardened.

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
  - ⚠️ _Security:_ the markdown `cellTemplate` injects `marked.parse()` output straight into the cell via `innerHTML` with no sanitization. `notes` is file-controlled and F10 adds pasted-link rich text, so this is an XSS vector. Wrap with [`DOMPurify`](https://github.com/cure53/DOMPurify) (`DOMPurify.sanitize(marked.parse(raw))`) — natural to do alongside F10.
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

### M5 — AG Grid Community prototype ✓ (`apps/ag-grid`, port 5175)

Package: `ag-grid-community@^32` + `ag-grid-react@^32`

Working features:

- All 30 rows rendered with React `cellRenderer`s: image thumbnails, star ratings, rendered markdown (real HTML via `dangerouslySetInnerHTML`), formatted numbers with unit, enum chips with colour coding, tags chips, URL anchor links
- Column sort (click header) — built-in
- Floating filter row (`floatingFilter: true`) — built-in Community feature
  - Text filter (`agTextColumnFilter`) for name/enum/tags/url/markdown
  - Number filter (`agNumberColumnFilter`) for price and rating
- Column resize (drag column border) — built-in via `resizable: true`
- Column reorder (drag column header) — built-in by default (no extra prop needed)
- Inline editing:
  - Text, markdown, url: default text editor
  - Number, rating: `agNumberCellEditor`
  - Enum: `agSelectCellEditor` with values from schema options
  - Saves to `data.jsonc` with surgical JSONC writes (comments and formatting preserved)
- Two-way live sync: same WS pattern as Glide/RevoGrid; AG Grid's `getRowId`-based incremental diff preserves filters/sort/selection on external file changes
- Header bar with library name + live/offline sync indicator
- `ModuleRegistry.registerModules([ClientSideRowModelModule])` at module level

Key AG Grid API notes (for reference):

- `ModuleRegistry.registerModules([ClientSideRowModelModule])` required once before first render
- `AllCommunityModule` does not exist in v32.3.9 — use `ClientSideRowModelModule` instead
- `cellRenderer` accepts a React functional component (`ICellRendererParams`) — full JSX, no h() needed
- `onCellValueChanged` fires after edit: `e.node.rowIndex`, `e.colDef.field`, `e.newValue`
- `getRowId` enables incremental row diff when `rowData` prop changes — filters/sort survive
- `valueParser` needed for number columns to convert string input back to number
- `valueFormatter` controls display text (replaces cellRenderer for simple formatting)
- `rowSelection="single"` — single-row highlight; multi-cell range is Enterprise

Gaps (noted for FINDINGS.md):

- **agSetColumnFilter**: enum checkbox-dropdown filter is Enterprise; Community uses agTextColumnFilter (type to filter by value)
- **Range/multi-cell selection**: Excel-style cell range selection is Enterprise
- **Advanced filter**: Enterprise only
- **Excel-like copy/paste** (range): Enterprise only
- **Tags editing**: no built-in array editor — read-only display
- **Image editing**: read-only display
- **Add/delete rows**: not attempted this phase

---

## Grid selection decision

**Interim winner: RevoGrid** (`apps/revogrid`, port 5174)

Reasoning:

- Multi-cell area selection (shift+click, range copy/paste to/from Excel/Sheets) is a must-have. RevoGrid supports this natively in the Community build (`range={true}`). AG Grid puts it behind Enterprise (paid). This alone disqualifies AG Grid.
- Glide's canvas rendering makes editing-heavy features (rich text, tag chips with delete buttons, paste-to-image, etc.) significantly harder to implement than RevoGrid's HTML/React cell model.
- RevoGrid has built-in sort, filter, resize, reorder, and range selection — all Community/MIT.

"Interim" qualifier: if a dealbreaker surfaces during feature development, revisit.

All further feature work targets `apps/revogrid` exclusively.

---

## Feature backlog summary

🟢 Easy (quick config / small code change) · 🟡 Medium (custom component or moderate logic) · 🔴 Hard (significant new subsystem or complex integration)

| #   | Done | Feature                                    | Difficulty | Key challenge                                                                                      |
| --- | ---- | ------------------------------------------ | ---------- | -------------------------------------------------------------------------------------------------- |
| F01 | ✅ | Multi-cell area select + copy/paste        | 🟢 Easy    | Add `range={true}` to RevoGrid; verify TSV clipboard works with Excel/Sheets                       |
| F02 | ✅ | Row drag-to-reorder                        | 🟡 Medium  | Check RevoGrid built-in row drag support; write new row order back to `data.jsonc`                 |
| F03 | ⬜️ | Markdown editor popup (taller)             | 🟡 Medium  | Register a custom RevoGrid editor component; split-pane raw+preview layout                         |
| F04 | ⬜️ | Enum dropdown editor                       | 🟡 Medium  | Register a custom select editor in RevoGrid; feed `options` from schema                            |
| F05 | ⬜️ | Tags editing UI (chips + add/remove)       | 🟡 Medium  | Custom editor component with chip UI; save array back via JSONC write                              |
| F06 | ✅ | Correct field-type parsing                 | 🟢 Easy    | Coerce value by column type in `onAfteredit` before `jsonc-parser.modify`                          |
| F07 | ✅ | Delete tags and photos                     | 🟢 Easy    | Handle Delete/Backspace on selected cell; write `null` / `[]` back to disk                         |
| F08 | ⬜️ | Active filter indicator on column header   | 🟡 Medium  | Custom header template or CSS targeting RevoGrid's filter-active state                             |
| F09 | ⬜️ | Undo / redo (cmd+Z, IndexedDB via `idb`)   | 🟡 Medium  | Library-backed history instead of hand-built: (A) immer `produceWithPatches` or (B) `zundo` + zustand; persist patch log via `idb`; two owners (fs / webapp) |
| F10 | ⬜️ | Rich text editing (paste URL as hyperlink) | 🔴 Hard    | TipTap (or similar) in custom editor; Markdown `[text](url)` serialisation; HTML renderer in cell  |
| F11 | ⬜️ | Paste photo from clipboard → filesystem    | 🔴 Hard    | Clipboard API + new `/api/upload-asset` endpoint in file-sync plugin; cell update                  |
| F12 | ⬜️ | Multiple images field (append on paste)    | 🔴 Hard    | New `images[]` column type + thumbnail strip renderer; depends on F11 upload endpoint              |
| F13 | ✅ | Add / remove rows                          | 🟢 Easy    | Toolbar button appends blank row; delete selected row; both via JSONC write                        |
| F14 | ⬜️ | Add / remove columns                       | 🟡 Medium  | Column-picker UI; write new column to `schema.jsonc`; add/remove key from all rows in `data.jsonc` |
| F15 | ⬜️ | Change column type                         | 🔴 Hard    | Type-migration logic (best-effort value coercion); update `schema.jsonc` + re-coerce `data.jsonc`  |
| F16 | ⬜️ | Fix local asset serving (`/table-assets/*`)| 🟡 Medium  | `sirv` static route is shadowed by Vite's SPA fallback — requests fall through to `index.html`     |
| F17 | ⬜️ | Fix markdown copy/paste round-trip         | 🟡 Medium  | Copy must put raw markdown on the clipboard, not rendered HTML/text — rendered multi-block content is being split across cells on paste |
| F18 | ⬜️ | Highlight cells changed by external edits  | 🟡 Medium  | Diff old vs. new row data on file-sync update; apply a fading ring style to changed cells, then clear it once the animation ends      |
| F19 | ⬜️ | Reset/clear button for active sort & filter| 🟡 Medium  | RevoGrid doesn't surface sort/filter state to the host app (same gap as F08); detect it via grid events and clear via the grid API    |
| F20 | ⬜️ | Persist sort/filter settings to `schema.jsonc` | 🟡 Medium | Write active sort/filter state into `schema.jsonc` via surgical JSONC edit; restore on load; pairs with F19's reset                   |
| F21 | ✅ | JSON Schema for `schema.jsonc` (autocomplete) | 🟢 Easy  | Author a JSON Schema for the table-schema shape; wire it up via `$schema` or VSCode's `json.schemas` for editor autocomplete/validation |

---

## Feature backlog (post-prototype, RevoGrid)

Work through these one at a time. Each feature gets its own git commit and a human review pause before the next begins.

> **Convention:** this `progress.md` is the living source of truth. Every future change — feature, fix, or refactor — must update this file as part of the same work: flip the backlog-table status, add/expand the feature's detail section with what was actually built and any gotchas, and note follow-ups. This happens automatically without needing to be asked.

### F01 — Multi-cell area select + copy/paste ✅ implemented

Enabled `range={true}` on the RevoGrid component (`RevoTable.tsx`). Shift+click range selection, Ctrl+C/Ctrl+V TSV clipboard, and range-clear are RevoGrid built-ins — no extra glue needed. Human review of the Excel/Sheets round-trip still pending (per §3 "no headless browser testing" policy).

### F02 — Row drag-to-reorder ✅ implemented

Row drag handles reorder rows and write the new order back to `data.jsonc`, and column drag-to-reorder now also persists to `schema.jsonc`.

**Shared utility — `reorderArrayElements` (`apps/revogrid/src/lib/reorderJsonc.ts`):**
A pure `(text, path, newOrder) → string` function that moves original JSONC text spans rather than re-serializing values. This preserves per-element formatting and comments through reorder. Two comment scopes are handled: comments inside an element travel automatically (within its span); own-line comments directly above an element travel with it (cases 1 & 2 from the spec). Known limitation (accepted): a trailing same-line comment stays attached to its slot position rather than moving with the element — the output is still valid JSONC, values reorder correctly, and the comment is simply positionally fixed. A companion `moveIndex(n, from, to)` helper builds the permutation array for single-element moves.

**Why not `modify`/`applyEdits` for reorder:** `jsonc-parser`'s `modify` serializes the moved value back to a single-line JSON string, collapsing multi-line formatting and dropping JSONC comments. The text-span approach avoids this by moving the source characters directly. All other mutations (cell edits, add/delete row) continue to use `modify`/`applyEdits` as before.

**F02 — row drag:** RevoGrid's `roworderchanged` event fires `{ from, to }` before the grid reorders its own store. `useRowReorder` (already wired) calls `preventDefault()` to cancel that internal reorder and calls `moveRow(from, to)` instead, keeping the grid as a thin controlled view over `rows`. `moveRow` now uses `reorderArrayElements(rawDataRef.current, [], moveIndex(n, from, to))` → `persist(updatedRaw, prev => newOrder.map(i => prev[i]))`. Drag is silently rejected when a sort or filter is active (visible row count or order differs from source) — this is the safest choice since the visual index would not match the file index.

**Column reorder persistence:** `columndragend` fires from the ColumnMovePlugin via `dispatchEvent` (not a Stencil EventEmitter), so it isn't in the React JSX prop types. Wired via `useEffect` + `addEventListener("columndragend", ...)` on the grid element. On each drag end, `reorderColumns(order)` in `useTableData` writes `reorderArrayElements(rawSchemaRef.current, ["columns"], order)` to disk via `saveFile(schemaRelPath, ...)` — optimistic stamping + revert on failure, same pattern as `persist`. No in-memory `columns` array update is emitted after a column reorder because that would reset sort/filter state; the visual order is already correct from RevoGrid's internal move.

**`rawSchemaRef`:** Seeded from `initialSchemaRaw` (baked at server start); updated on every schema write. No live re-sync — `subscribeToFileChanges` only watches `dataRelPath`, so there is no echo risk.

**`schemaRelPath` threading:** `__SCHEMA_REL_PATH__` was already defined in `vite.config.ts`; it's now declared in `App.tsx` and passed down through `RevoTable` props to `useTableData`.

**Tests:** `reorderJsonc.test.ts` (vitest) covers all 5 required cases (inner comment, leading own-line comment, trailing comment, no-op/single-element, nested `["columns"]` path). The utility was also smoke-tested with a standalone node:test script (14/14 pass) before the vitest suite was authored. Run with `pnpm test` after `pnpm install` (vitest added to `devDependencies`).

**SyntaxKind / isolatedModules note:** `jsonc-parser` exports `SyntaxKind` as an ambient const enum. `tsc --noemit` with `isolatedModules: true` forbids referencing ambient const enums. Resolved by using numeric literals (`12`, `13`, `17`) with constants named `SK_LINE_COMMENT`, `SK_BLOCK_COMMENT`, `SK_EOF` — values are stable across jsonc-parser v3.x and verified against the UMD runtime build.

### F03 — Markdown editor popup (taller)

When editing a `markdown` column, open a taller popup editor (not a single-line input). Ideally a split-pane: raw markdown on the left, live preview on the right. Save on blur/confirm.

### F04 — Enum dropdown editor (RevoGrid gap)

Editing a `type` (enum) cell should show a dropdown of the allowed values from `schema.jsonc`, not a free-text input. Wire `options` from the schema column into a custom select editor.

### F05 — Tags editing UI

Clicking into a `tags` cell opens an editor showing existing tags as removable chips, plus an input to add new tags. Save writes the updated array back to `data.jsonc`.

### F06 — Correct field-type parsing ✅ implemented

Added `coerceValue(col, raw)` in `RevoTable.tsx`: `number`/`rating` values are converted to a JSON number (or `null` if empty/unparsable) before `jsonc-parser.modify`; other types pass through unchanged. Wired into `handleAfteredit` ahead of the surgical write.

### F07 — Delete tags and photos ✅ implemented

Track the focused cell via `onAfterfocus` (`{ rowId, column }`); a `keydown` handler on the grid wrapper intercepts Delete/Backspace on `image`/`tags` cells and writes `null`/`[]` via the same surgical-write path as edits (`emptyValueFor(col)`).

### F08 — Active filter indicator on column header

When a filter is active on a column, visually distinguish its header (e.g. highlight colour, icon). RevoGrid may need a custom header template or CSS targeting the filter state.

### F09 — Undo / redo (cmd+Z / cmd+shift+Z)

Intercept cell edits and maintain a history stack. Support two "owners" of history entries: `filesystem` (external file change) and `webapp` (in-browser edit). Undo reverts the last entry; redo re-applies it. History stored per table path, persisted across page reloads via `idb` (the IndexedDB wrapper library).

**Don't hand-build the history subsystem** (this is why it was originally scoped 🔴). Two viable library-backed approaches — pick one before starting:

- **Option A — immer `produceWithPatches`.** Each edit runs through immer, which emits both the forward patch and its inverse patch. The list of inverse patches *is* the undo stack (and the forward patches are the redo stack); `applyPatches` replays either direction. Store/state-agnostic, so it drops straight into the current `useState`/`persist` flow with no architecture change. Persist the patch log with `idb` as above.
- **Option B — [`zundo`](https://github.com/charkour/zundo).** A temporal middleware for a [zustand](https://github.com/pmndrs/zustand) store: wrap the store and you get `undo()`/`redo()`/`clear()` plus a bounded history for free, with built-in `partialize`/`limit`/`equality` options. Lower-effort if grid state is migrated into a zustand store anyway; heavier if it isn't, since it implies adopting zustand. Still persist via `idb`.

Either way the two "owners" (`filesystem` vs `webapp`) become tags on history entries. This drops the feature to 🟡.

### F10 — Rich text editing (links in text fields)

For `text` and `markdown` columns: if the user has a URL in the clipboard and text selected, pasting should insert a hyperlink (Markdown `[text](url)` for markdown columns; a `<a>` for text columns). Use a lightweight rich text editor (e.g. TipTap) in the cell editor popup. The cell renderer should display rendered HTML with clickable links. **Sanitize before render** — wrap the rendered HTML with [`DOMPurify`](https://github.com/cure53/DOMPurify) (see the XSS note under M4); this work also closes that existing gap in the markdown cell template.

### F11 — Paste photo from clipboard → filesystem

When a `image` cell is selected and the user pastes (Ctrl/Cmd+V) an image from the clipboard (e.g. a screenshot), the image should be written to `assets/` in the `.table` directory and the cell value updated to its relative path. Requires a new `/api/upload-asset` endpoint in the `file-sync` Vite plugin.

### F12 — Multiple images field

Add a new column type `images` (array of image paths/URLs). The cell renderer shows a horizontal strip of thumbnails. Pasting an image appends to the array (does not replace). Requires the same `/api/upload-asset` endpoint as F11.

### F13 — Add / remove rows ✅ implemented

Added a small toolbar above the grid with "+ Add row" (appends a blank row seeded via `buildBlankRow`, with the next zero-padded `id`, using `modify(..., { isArrayInsertion: true })`) and "Delete row" (removes the focused row via `modify(path, undefined, {})`, disabled when no row is focused). Both go through the shared `persist` helper for surgical JSONC writes + optimistic state + revert-on-failure.

> _Note:_ the optimistic-apply + revert-on-failure logic in `persist` is hand-rolled. Fine at the current size; if mutation/rollback logic grows, TanStack Query's optimistic-update primitives cover this pattern. Awareness only — not recommended now.

### F14 — Add / remove columns

A "+" button at the end of the header row opens a small form to pick a column name and type. An existing column header has a context menu or button to delete it. Both operations write to `schema.jsonc` and purge/add the corresponding key from every row in `data.jsonc`.

> **Note:** Column drag-to-reorder now persists to `schema.jsonc` (implemented as part of F02). The `rawSchemaRef` + `saveFile(schemaRelPath, ...)` pattern established there is the correct write path for all future schema mutations (F14, F15, F20).

### F15 — Change column type

A column header context menu lets the user change a column's type. The schema is updated; cell values are migrated best-effort (e.g. number→text is lossless; text→number parses or sets null). Writes to both `schema.jsonc` and `data.jsonc`.

### F16 — Fix local asset serving (`/table-assets/*`)

🐛 Bug: requesting a local asset directly, e.g. `http://localhost:5174/table-assets/assets/barista-pro-x.jpg`, returns the contents of `apps/revogrid/index.html` instead of the image. The `sirv`-backed static route documented under M1 (§ "Static asset route") is apparently being shadowed — likely Vite's SPA history-fallback middleware is matching `/table-assets/*` and returning `index.html` before `sirv` gets a chance to serve the file from `tableDir/assets/`. Needs the `sirv` middleware (or an equivalent `configureServer` route) registered ahead of Vite's fallback in `packages/file-sync/src/plugin.ts`. Image cells that reference local `assets/*.jpg` paths are presumably also broken in-grid as a result — verify once fixed.

### F17 — Fix markdown copy/paste round-trip

🐛 Bug: copying a markdown cell's value and pasting it back into the same cell incorrectly fans the content out across multiple cells. Example: copying `Serious machine. Needs a **grinder** and ideally a water filter. > Temperature stability is excellent.` and pasting it back fills **three** cells, each holding a fragment of the *rendered* markdown (paragraph / bold / blockquote become separate chunks). Root cause is presumably that the cell's clipboard payload is the rendered HTML/text (with block-level line breaks) rather than the raw markdown source — RevoGrid's range-paste (F01, `range={true}`) then interprets each line as a separate row/cell, the same way pasting multi-line TSV from Excel would. Fix: the markdown column's copy handler should serialize the *raw* `notes` string (single cell, single line) to the clipboard, not the rendered `innerHTML`/`textContent`.

### F18 — Highlight cells changed by external file edits

When `data.jsonc` changes on disk (a server-side / external edit) and live-sync pushes the new rows into the grid, visually flag exactly which cells changed — e.g. a coloured ring around the cell that fades out over ~1–2s. Requires diffing the previous row snapshot against the incoming one (matched by row `id` + column key) to compute the changed-cell set, then applying a transient CSS class (ring + opacity/box-shadow transition) to just those cells, removed automatically once the animation completes (e.g. via `transitionend` or a timeout). Should not fire for the browser's own optimistic writes — only for changes that arrive via the file-watcher path (`subscribeToFileChanges`), which the existing content-equality echo guard already distinguishes from echoes of our own saves.

### F19 — Reset / clear button for active sort & filter

When any column has an active sort or filter, show a "Clear"/"Reset" button in the toolbar that clears all of them in one click. Builds on the same gap noted in F08 — RevoGrid doesn't surface sort/filter state to the host app as a prop, so the toolbar needs another way to know *whether* to render the button (likely listening for RevoGrid's sort/filter-applied custom events, or reading state off `gridRef.current`) and a way to clear it (the grid's reset API, or re-applying `columns`/`source` with sort/filter config stripped).

### F20 — Persist sort/filter settings to `schema.jsonc`

Persist the active sort and filter configuration to disk so it survives page reloads, reusing `schema.jsonc` (already the per-table config file) rather than introducing a new one. On load, read any saved sort/filter state from `schema.jsonc` and apply it to the grid; on change, write it back using the same surgical-JSONC-edit + two-way sync pattern already used for `data.jsonc` (`modify`/`applyEdits` + `persist`). Pairs naturally with F19 — the reset button should clear both the live grid state and the persisted entry, and the JSON Schema from F21 should describe the new field's shape.

### F21 — JSON Schema for `schema.jsonc` ✅ implemented

Authored `schemas/table-schema.schema.json` (Draft-07) describing the full shape — `title` + `columns[]` with `key`/`label`/`type`/`unit`/`options`/`max` — mirroring [`types.ts`](apps/revogrid/src/types.ts). Includes hover `description`s on every field, an `enum` of the eight valid column types, and an `if`/`then` that requires `options` when `type` is `"enum"`. `additionalProperties: false` at both the root and column level, so typos and stray keys are flagged.

Wired via an inline `"$schema": "../../../../schemas/table-schema.schema.json"` pointer added to all three `coffee-machines.table/schema.jsonc` files (revogrid/glide/ag-grid). Chose the inline pointer over a `.vscode/json.schemas` mapping because it's self-contained and reliable with JSONC `//` comments; the schema explicitly permits the `$schema` key, and `parseSchema` only reads `title`/`columns`, so the extra key is inert at runtime.

Verified with `ajv` (Draft-07): schema compiles, all three files validate, and negative cases (enum without `options`, unknown column type, missing `title`, unknown column prop) are correctly rejected.

> _Note for F20:_ the schema uses `additionalProperties: false`, so when F20 adds a persisted sort/filter field it must be described here too, or editors will flag it as invalid.

---

## Repo layout (current)

```
terratable-2/
├─ packages/file-sync/     # shared sync bridge (complete)
└─ apps/
   ├─ glide/               # ✓ M3 done — port 5173
   ├─ revogrid/            # ✓ M4 done — port 5174
   └─ ag-grid/             # ✓ M5 done — port 5175
```

Run: `pnpm dev:glide` / `pnpm dev:revogrid` / `pnpm dev:aggrid`
