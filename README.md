# terratable

A local `.table` file viewer and editor with an Airtable-like UI. Three competing grid library prototypes are evaluated side-by-side before a winner is chosen for the final `npx`-runnable package.

## Requirements

- Node ≥ 26
- pnpm ≥ 9

## Dev

```sh
# Glide Data Grid prototype
pnpm dev:glide

# RevoGrid prototype
pnpm dev:revogrid

# AG Grid Community prototype
pnpm dev:aggrid
```

## Repository layout

```
terratable/
├─ packages/file-sync/     # shared, schema-agnostic two-way file⇄browser bridge
└─ apps/
   ├─ glide/               # Vite + React + Glide Data Grid
   ├─ revogrid/            # Vite + React + RevoGrid
   └─ ag-grid/             # Vite + React + AG Grid Community
```

## .table format

Each `*.table` directory contains:
- `schema.jsonc` — column definitions
- `data.jsonc` — all rows as a single JSONC array
- `assets/` — local image files (optional)

See `terratable.md` for full specification.
