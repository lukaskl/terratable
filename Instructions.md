# terratable (Local `.table` Viewer/Editor) — Prototype Lab

**Self-contained build instructions.** Anyone (human or AI agent) should be able to execute this with zero prior context. It compacts a longer design discussion into the decisions, constraints, and milestones needed to build and judge three competing prototypes.

---

## 1. Goal

**The project is named terratable.**

Build a **local file table viewer and editor** whose look and feel are as close as possible to **Airtable / NocoDB**: rich cells (notably **images**, plus enum/tag chips, links, rendered text), with **column sorting, filtering, resizing, and reordering**, and **inline editing**.

The data lives as **plain files on disk** (the source of truth). The app reads those files, renders an editable grid in the browser, and keeps disk and browser in sync **both ways in real time**.

We are **not yet committing to a grid library**. This phase builds **three isolated prototypes**, each runnable via an NPM script (`pnpm dev` per app), so we can compare them hands-on. Once a winner is chosen, a later phase extracts it into a standalone package runnable via `npx`.

Libraries to prototype:

1. **Glide Data Grid**
2. **RevoGrid**
3. **AG Grid (Community edition)**

---

## 2. Decisions already settled (do not relitigate)

These came out of the design discussion and are fixed for this phase:

- **Source of truth = plain files in git.** Not a database, not a hosted tool (Airtable/Notion/etc.). Files are portable across any agent (Claude, Codex, a human in an editor) and diffable in git. Every grid is just a _swappable view_ over the same kind of files.
- **On-disk layout:** comparison topics are folders; each table is a directory whose name ends in **`.table`**, containing a **schema file** plus a **single data file** that holds all rows as an array. Both files are **JSONC** (JSON with Comments, `.jsonc` extension); plain `.json` is also accepted. `.jsonc` is the preferred extension because it allows annotating the schema and data with comments without breaking parsing.
- **Sync model = a single, shared, schema/data-agnostic file-bridge.** One shared dev package (`packages/file-sync`) handles two-way sync and is imported by all three apps, so we judge the _grid_, not three different sync implementations. **The sync engine knows nothing about schemas, columns, or row structure** — its only job is to cross the gap between the browser and the local filesystem. It transports **opaque file contents** (path + raw string); parsing and interpreting that content is each app's responsibility. The dev server watches files and **pushes** changes to the browser (no polling, no File System Access API); the browser writes back via a request to the dev server.
- **Push transport is pluggable — WebSocket or SSE.** The server→browser push channel may be a WebSocket (Vite already runs one) or Server-Sent Events; SSE is perfectly adequate because the only thing it carries is one-directional "file X changed, here is its content." The browser→disk write path uses whichever transport integrates most cleanly with the chosen library — HTTP request, WebSocket message, or otherwise. Pick per app based on clean integration with that library; the choice is not load-bearing.
- **`xlsx` is an export target only, never the source of truth.** Out of scope for these prototypes.
- **Per-tool schema/data is allowed.** There is **no** requirement for one unified schema shared across the three apps. Each app may shape its own schema and data files however its grid library prefers. (Keep the _conceptual_ columns identical across apps anyway — see §6 — so the scores are comparable.)

---

## 3. Scope of this phase

- Three **isolated** apps, one per library. They do not depend on each other.
- Each app loads a **coffee-machines** sample table (§6) and presents it as an Airtable-like editable grid.
- Each app demonstrates the **acceptance checklist** in §9.
- Each app is independently launchable and, ideally, independently extractable later.
- We finish by **scoring** each app against the rubric in §11 and writing a `FINDINGS.md`.

Explicitly **out of scope now:** the eventual `npx` package, unified schema/data, multi-table navigation UI, auth, deployment. (See §12.)

**Build policy for this phase — lean on built-ins, do not hand-build.** Use the richest features each library offers **out of the box**. When a desired capability is _missing_ from a library (e.g. Glide has no built-in sort/filter), **do not build a custom implementation yet** — leave it out and **record it as a gap** in `FINDINGS.md`. The point of this phase is to feel what each tool gives for free; custom work comes only after a winner is chosen.

**Validation policy — no headless browsers or automated UI testing.** Do not run Playwright, Puppeteer, headless Chrome, or any other automated browser tool to validate that an app is working. Once an app reaches a runnable state (i.e. `pnpm dev` starts without errors and the page loads), **stop and ask the human to review it**. Relay any feedback from that review before continuing.

---

## 4. Tech stack & constraints

- **Node v26** (already installed). Pin it: `.nvmrc` = `26`, and `"engines": { "node": ">=26" }` in root `package.json`.
- **pnpm workspaces** (monorepo). `packageManager` field set to a recent pnpm.
- **Latest TypeScript** (`typescript@latest`), `strict: true`.
- **React + Vite** for all three apps. Rationale: Glide is React-only, so React is the common denominator; Vite gives us a dev server with an existing WebSocket + file watcher we can reuse for data sync, plus HMR. RevoGrid and AG Grid both ship React wrappers, so this keeps the three comparable.
- **Tailwind v4** for all additional styling.
- **`jsonc-parser`** for all JSONC/JSON file reads and surgical writes. Always use `jsonc-parser.parse()` to read (tolerates comments and trailing commas); use `modify()` + `applyEdits()` to write **only the changed values**, leaving the rest of the file — formatting, comments, key order — completely untouched. Never round-trip through `JSON.parse` + `JSON.stringify`.
- **Coding Best Practices:** Write clean, maintainable code. Utilize the **early return pattern** to reduce nesting, and **keep functions short** (if a function grows too long, extract the logic into smaller, focused helper functions).
- **Licensing preference: MIT.** Avoid anything whose needed features sit behind a paywall where avoidable (see AG Grid notes in §8). **Do not** introduce Handsontable as a fallback — it is proprietary and free only for non-commercial use.

---

## 5. Repository layout

```
terratable/
├─ pnpm-workspace.yaml          # packages: ["apps/*", "packages/*"]
├─ package.json                 # root scripts, engines.node >=26, packageManager
├─ .nvmrc                       # 26
├─ tsconfig.base.json           # strict; extended by each app
├─ .gitignore                   # node_modules, dist, .DS_Store
├─ README.md
├─ terratable.md                # this document
├─ packages/
│  └─ file-sync/                # shared, schema-agnostic two-way file⇄browser bridge
│     ├─ src/plugin.ts          # Vite plugin: watch→push (WS or SSE) + write endpoint + static image route
│     ├─ src/client.ts          # browser util: fetch file contents + subscribe to "file changed" events
│     └─ src/types.ts
└─ apps/
   ├─ glide/                    # Vite + React + Glide Data Grid
   │  ├─ data/coffee-machines.table/   # schema.jsonc + data.jsonc (this app's copy)
   │  ├─ src/
   │  └─ vite.config.ts
   ├─ revogrid/                 # Vite + React + RevoGrid
   └─ ag-grid/                  # Vite + React + AG Grid Community
```

Root scripts (so each app is one command):

```jsonc
{
  "scripts": {
    "dev:glide": "pnpm --filter glide dev",
    "dev:revogrid": "pnpm --filter revogrid dev",
    "dev:aggrid": "pnpm --filter ag-grid dev"
  }
}
```

---

## 6. The `.table` format and sample dataset

Each app owns a copy of the same dataset so comparisons are apples-to-apples. Use **coffee machines** — it naturally exercises every rich-cell type.

A `*.table` directory contains a schema, a single data file for all rows, and (optionally) local image assets:

```
coffee-machines.table/
├─ schema.jsonc         # preferred; plain .json also accepted
├─ data.jsonc           # preferred; plain .json also accepted — single array, all rows
└─ assets/              # local image files, referenced by relative path from items
   ├─ acme-one.jpg
   └─ ...
```

**Row storage: all rows in one file.** `data.jsonc` is a JSONC array containing every row. There are no per-row files. This keeps the dataset a single, diffable unit and makes atomic disk writes straightforward.

**JSONC throughout.** Both `schema.jsonc` and `data.jsonc` are JSONC files. Plain `.json` is accepted for compatibility, but `.jsonc` is preferred so that human editors (and the apps themselves) can annotate the files with comments. All reads go through `jsonc-parser.parse()`; all writes go through `jsonc-parser.modify()` + `applyEdits()` to guarantee surgical, format-preserving edits (see §7).

**`schema.jsonc`** (tool-neutral starting point; an app may transform it into its grid's native column config):

```json
{
  "title": "Coffee Machines",
  "columns": [
    { "key": "name", "label": "Name", "type": "text" },
    { "key": "image", "label": "Photo", "type": "image" },
    { "key": "price", "label": "Price", "type": "number", "unit": "EUR" },
    {
      "key": "type",
      "label": "Type",
      "type": "enum",
      "options": ["capsule", "drip", "espresso"]
    },
    { "key": "rating", "label": "Rating", "type": "rating", "max": 5 },
    { "key": "tags", "label": "Tags", "type": "tags" },
    { "key": "notes", "label": "Notes", "type": "markdown" },
    { "key": "url", "label": "Link", "type": "url" }
  ]
}
```

**`data.jsonc`** — note the `image` field supports **both** a remote URL and a relative local path; the app/sync layer resolves which is which. All rows are contained in this single array:

```json
[
  {
    "id": "0001",
    "name": "Acme Capsule One",
    "image": "https://example.com/acme-one.jpg",
    "price": 129,
    "type": "capsule",
    "rating": 4,
    "tags": ["compact", "fast-warmup"],
    "notes": "Great for **mornings**. Limited milk frothing.",
    "url": "https://example.com/acme-one"
  },
  {
    "id": "0002",
    "name": "Barista Pro X",
    "image": "assets/barista-pro-x.jpg",
    "price": 749,
    "type": "espresso",
    "rating": 5,
    "tags": ["pid", "dual-boiler"],
    "notes": "Serious machine. Needs a **grinder** and ideally a water filter.",
    "url": "https://example.com/barista-pro-x"
  }
]
```

**Both image sources must work.** A remote `https://…` value loads directly in the browser. A relative value like `assets/barista-pro-x.jpg` is resolved against the `.table` directory and served by the sync package's **static image route** (a tiny read-only file server scoped to the table folder). Seed the sample data with a mix of both so each grid is tested against remote and local images.

Seed roughly **30 items** with a spread of types/tags so filtering and sorting have something to chew on. Thirty rows × ~eight columns is the **baseline scale**; note in findings how each grid would behave well beyond that.

> The column **types** are the contract every grid must render richly: `image` → an actual thumbnail in the cell; `enum`/`tags` → chips; `markdown` → rendered (not raw) text; `rating` → stars; `url` → a clickable link; `number` → right-aligned/formatted.

---

## 7. Two-way live sync — requirements and gotchas

The sync engine is a **dumb, schema-agnostic pipe** between the browser and the filesystem. It does exactly three things and understands nothing about tables, columns, or rows:

1. **disk → browser:** watch the table directory; when a file changes, push `{ path, content }` (raw string) to the browser over the push channel (WebSocket _or_ SSE).
2. **browser → disk:** accept a write request carrying `{ path, content }` and write the raw string to that path. The transport for this direction (HTTP, WebSocket message, or otherwise) is chosen per app based on what integrates most cleanly.
3. **serve local assets:** a read-only static route that serves files (e.g. images) from inside the `.table` directory, so `assets/foo.jpg` references resolve.

**Division of responsibility.** The sync package never parses JSON schema or rows — it moves bytes. **Each app's client layer** parses the file content with `jsonc-parser.parse()`, maps it to its grid's data model, and — critically — **patches the affected row into grid state in place** so the user's filters, sort, scroll, and selection survive. The engine stays reusable across all three prototypes precisely because it is ignorant of their differing schemas.

Implement it as a Vite plugin that reuses Vite's dev server. Sketch (note: transports raw content, not parsed JSON; HTTP method shown is illustrative — use whatever transport integrates cleanly):

```ts
// vite plugin — schema-agnostic file⇄browser bridge
import { readFileSync, writeFileSync } from "node:fs";

export function fileSync({ tableDir }: { tableDir: string }) {
  const recentWrites = new Map<string, number>(); // echo-loop guard

  return {
    name: "file-sync",
    configureServer(server) {
      // browser -> disk  (raw content; engine does not interpret it)
      server.middlewares.use("/api/save", (req, res) => {
        if (!isWriteRequest(req)) {
          res.statusCode = 405;
          return res.end("Method Not Allowed");
        }

        let body = "";
        req.on("data", (chunk) => (body += chunk));
        req.on("end", () => {
          const { path, content } = JSON.parse(body); // { path, content: string }
          recentWrites.set(path, Date.now());
          writeFileSync(path, content); // write bytes as-is
          res.end("ok");
        });
      });

      // (separately) a read-only static route under `${tableDir}/assets` for local images

      // disk -> browser  (push raw content; WS shown, SSE is an equally valid swap)
      server.watcher.add(`${tableDir}/**/*`);
      server.watcher.on("change", (path) => {
        // TODO: find a more robust way to ignore our own changes — this is a simple
        // timestamp guard, but it could be fooled by two edits within 300 ms, or a
        // legit external edit within that window. A checksum/hash would be more reliable.
        if (isRecentOwnWrite(recentWrites, path)) return; // skip our own write

        server.ws.send({
          type: "custom",
          event: "file:changed",
          data: { path, content: readFileSync(path, "utf8") },
        });
      });
    },
  };
}

function isWriteRequest(req: { method?: string }): boolean {
  return req.method === "POST" || req.method === "PUT";
}

function isRecentOwnWrite(
  recentWrites: Map<string, number>,
  path: string,
  windowMs = 300
): boolean {
  return Date.now() - (recentWrites.get(path) ?? 0) < windowMs;
}
```

**Non-negotiable gotchas every implementation must handle:**

- **JSONC-aware writes — never reformat the file.** Files may contain comments and intentional formatting. Passing a cell value through `JSON.parse` + `JSON.stringify` would silently strip all comments and reformat every line. Instead, each app must: (1) keep the last-known **raw text** of the file in state alongside the parsed JS object; (2) on each cell edit, call `jsonc-parser.modify(rawText, jsonPath, newValue, {})` to obtain a minimal list of text edits; (3) call `jsonc-parser.applyEdits(rawText, edits)` to produce the updated raw text — only the touched characters differ; (4) send that raw text to disk via the write endpoint as usual. The sync engine remains a dumb pipe; JSONC awareness lives entirely in the app layer.
- **Echo loop.** When the browser writes a file, the watcher will fire "changed"; suppress the event your own write just caused (timestamp guard above), or you get an infinite loop / cursor fights.
- **Atomic writes.** Editors and `git` often save by writing a temp file then renaming, which fires `add`/`unlink` (not `change`) and can hand you a half-written file. Use chokidar's `awaitWriteFinish` so you only read once the file is stable.
- **Bulk events.** `git checkout`/`pull` fires a storm at once. Debounce, and ignore `.git`.
- **View state must survive.** On a disk→browser update, the app's client layer must **patch the affected row into grid state**; never trigger a full page reload. The user's current **filters, sort order, scroll position, and selection must not be lost.** This is a primary scoring axis. (The sync engine only delivers the changed bytes — preserving view state is the app's job.)
- **Concurrency.** With all rows combined in a single file and a solo workflow, last-write-wins is acceptable for this prototype, though it carries a clobber risk if edited concurrently in multiple places.

---

## 8. Per-library build notes & known gotchas

### Glide Data Grid (MIT)

- Canvas-rendered → scales to millions of rows; very fast.
- **Built-in cell types include `image` and `markdown`**, plus bubble (tags), uri, etc. — so rich cells are mostly configuration, not custom code.
- Multi-select of cells/rows/columns with keyboard navigation is built in.
- **Custom cells are drawn on canvas, not HTML.** There is _no_ arbitrary HTML in a resting cell; real DOM/HTML only appears in the **overlay editor** while a cell is being edited. If a requirement ever needs always-visible HTML in a cell, Glide cannot do it.
- **Filtering and sorting are NOT built in.** Per the §3 build policy, **do not hand-roll them in this phase** — ship Glide without sort/filter and record it as a gap. (Glide is judged here mainly on cell rendering, rich-cell ergonomics, editing, selection, and speed.)
- React-only. Peer deps for rich cells: `marked` (markdown), `lodash`, image carousel helper.

### RevoGrid (MIT)

- A Web Component with a React wrapper; framework-agnostic underneath.
- Range selection + keyboard navigation.
- **Cell templates can return HTML/components**, so images, chips, and rendered markdown are doable in-cell.
- Built-in sorting and filtering; column resize/reorder. Handles very large datasets.

### AG Grid — Community (MIT core)

- `cellRenderer` returns **HTML/React freely**, so rich image/markdown/chip cells are available **in the free Community build**.
- Keyboard navigation, single-cell editing, sorting, and **filtering including floating filters are Community/free.** Column resize and reorder are free.
- **Paywall warning:** Excel-style **range/cell selection**, enhanced Excel-like copy/paste, the advanced filter, integrated charts, pivot, and aggregation are **Enterprise (paid)**. So "select multiple cells like Excel" specifically is not free. Record clearly in findings which desired behaviors would require Enterprise. (Same caveat applies to `streamlit-aggrid`, if it ever comes up.)

---

## 9. Acceptance checklist (per app, this phase)

Demonstrate each item **using the library's built-in features**. Where a library lacks a capability, **leave it out and record it as a gap** (per the §3 build policy) — do not hand-build it now. The checklist is the target _feel_, not a mandate to fill every box with custom code.

- [ ] **App header** — each prototype has a persistent header bar: the library name (e.g. "Glide Data Grid") on the left; a **sync status indicator** ("live" / "offline") on the right that reflects the current WebSocket/SSE connection state.
- [ ] Columns render from the schema, with correct **per-type rendering**: image thumbnails (remote **and** local), enum/tag **chips**, **rendered** markdown, stars, clickable links, formatted numbers.
- [ ] **Movable** (reorderable) and **resizable** columns. _(built-in where available)_
- [ ] **Sortable** column headers. _(built-in where available)_
- [ ] **Column filters**, including **enum/set** filtering on `type` and `tags`. _(built-in where available)_
- [ ] **Inline editing** with keyboard navigation and a sensible per-type editor; edits **save reliably** to disk.
- [ ] **Live two-way sync:** editing the `data.jsonc` file on disk updates the browser, and editing a cell in the browser updates the file — **without losing filters/sort/scroll/selection, and without reformatting or stripping comments**.

**Nice-to-have** _(implement only if the library's built-ins support it; do not hand-build; record as a gap otherwise):_

- [ ] **Add / delete rows** — add a blank row at the bottom; delete selected rows; changes synced to `data.json`.
- [ ] **Add / delete columns** — add a new column (with type selector); remove an existing column; changes synced to `schema.json` and reflected in `data.json`.
- [ ] **Change column type** — convert a column between supported types in-place; synced to `schema.json`.

Record per app, in `FINDINGS.md`, which boxes were satisfied by built-ins and which are gaps that would require custom work.

---

## 10. Milestones (commit at each)

Make a git commit at the end of every milestone. Suggested messages in backticks.

- **M0 — Workspace scaffold.** `pnpm-workspace.yaml`, root `package.json` (engines node ≥26, root scripts, packageManager), `.nvmrc`, `tsconfig.base.json`, `.gitignore`, `README.md`. → `chore: init pnpm workspace (node 26, latest TS)`
- **M1 — Shared sync package.** `packages/file-sync`: schema-agnostic Vite plugin (watch→push over WS _or_ SSE, write endpoint, **static image route**, echo guard, `awaitWriteFinish`, ignore `.git`) + client subscribe util + types. Transports raw file contents only. → `feat(file-sync): schema-agnostic two-way file⇄browser bridge`
- **M2 — Sample dataset.** `coffee-machines.table` with `schema.jsonc` + `data.jsonc` (single array, all rows) covering all column types, with a **mix of remote-URL and local `assets/` images**, plus enums, tags, markdown notes, and inline JSONC comments to verify comment-preservation on write. → `feat(data): coffee-machines sample table`
- **M3 — Glide app.** Columns from schema, image + markdown cells, multi-select, sync wired, header bar with sync indicator. **No custom sort/filter** (not built in — record as a gap). → `feat(glide): glide-data-grid prototype`
- **M4 — RevoGrid app.** Columns from schema, HTML cell templates for image/tags/markdown, built-in sort/filter, resize/reorder, sync wired, header bar with sync indicator. → `feat(revogrid): revogrid prototype`
- **M5 — AG Grid Community app.** colDefs from schema, `cellRenderer`s for image/tags/markdown, floating filters + sort, resize/reorder, sync wired, header bar with sync indicator; document Enterprise gaps. → `feat(ag-grid): ag-grid community prototype`
- **M6 — Scoring.** `FINDINGS.md` scoring each app on the rubric in §11, with notes and screenshots. → `docs: prototype findings and scores`

---

## 11. Scoring rubric (score each prototype 1–5)

The original criteria had overlaps; consolidated into eight distinct categories:

1. **Airtable/NocoDB fidelity** — overall feel: movable/resizable columns, reorder, the polish of sort/filter UI.
2. **Rich-cell & image ergonomics** — image rendering quality, tag/enum chips, links, rendered markdown, and how easy these are to author.
3. **Inline editing UX** — keyboard navigation, multi-cell selection, per-type editors, save reliability.
4. **Filtering & sorting power** — especially enum/set filtering and multi-column sort; floating/quick filters.
5. **Live two-way sync** — latency, and whether **view state (filters/sort/cursor/scroll) survives** an external file change without cursor fights. _Chosen model is Node push (WebSocket or SSE); any polling-based approach scores lower here._
6. **Build & maintenance cost** — dependency weight, toolchain, lines of glue, and footprint for the eventual `npx` package.
7. **Scale headroom** — comfortable at the 30×30 baseline now, and how far it stretches (DOM ceiling vs. canvas).
8. **Licensing** — anything important behind a paywall. Mainly **AG Grid Enterprise** (range selection, Excel-like copy/paste, advanced filter, charts, pivot). Glide and RevoGrid are MIT. Prefer MIT; never adopt Handsontable (non-commercial only).

The winner will be evaluated by human. You do not need to evaluate them by code analysis alone; however, you can already see how these tools will be evaluated.

---

## 12. Next phase (not now)

Once a winner is chosen, extract it into a **standalone package runnable via `npx`** that points at any `*.table` directory and serves the viewer/editor. Keep that goal in mind while building — the more self-contained the winning app's sync + rendering code is, the cheaper this extraction will be.

---

## Locked choices (resolved with the requester)

1. **Shared, schema-agnostic sync package** (`packages/file-sync`), imported by all three apps. It bridges browser ⇄ filesystem only and never parses schema/data. See §2 and §7.
2. **Push transport is WebSocket or SSE**, chosen per app by whichever integrates best/most stably with that library. The browser→disk write path transport is similarly flexible — HTTP or WebSocket — chosen per app. See §2.
3. **Both image sources supported:** remote URLs and local files inside the `.table` directory (served by the sync package's static route). See §6–§7.
4. **Lean on built-ins; do not hand-build missing features this phase** — record gaps instead. Notably, Glide ships without sort/filter. See §3, §8, §9.
5. **React + Vite for all three** apps (common denominator forced by Glide; reuses Vite's dev server for the push channel).
6. **Each app keeps its own copy of the dataset** (same content; schema may be shaped per tool). Conceptual columns stay identical so scores compare fairly.
7. **All rows stored in a single `data.jsonc` array.** There are no per-row files. Plain `.json` is also accepted. See §6.
8. **JSONC throughout.** All `.table` files use JSONC. Reads go through `jsonc-parser.parse()`; writes go through `jsonc-parser.modify()` + `applyEdits()` for surgical, comment-preserving edits. `JSON.parse` / `JSON.stringify` are never used on table files. See §4 and §7.
9. **This document lives in the repo** (committed in M0 as `terratable.md`) so the building agent always has it alongside the code.
10. **No scaffolding produced here** — this file is instructions only; development happens in a separate environment.