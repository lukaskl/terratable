import React, {
  useCallback,
  useEffect,
  useMemo,
  useRef,
  useState,
} from "react";
import { RevoGrid } from "@revolist/react-datagrid";
import type {
  ColumnRegular,
  AfterEditEvent,
  BeforeSaveDataDetails,
  FocusAfterRenderEvent,
  RevoGridCustomEvent,
} from "@revolist/react-datagrid";
import { modify, applyEdits } from "jsonc-parser";
import { marked } from "marked";
import {
  resolveImageUrl,
  saveFile,
  requestFile,
  subscribeToFileChanges,
} from "@terratable/file-sync/client";
import { parseSchema, parseData } from "./parseTable.js";
import type { SchemaColumn, TableSchema, Row } from "./types.js";

// ── Types ─────────────────────────────────────────────────────────────────────

interface Props {
  initialSchemaRaw: string;
  initialDataRaw: string;
  /** Relative path to data.jsonc (e.g. "data.jsonc"), used on the WS wire. */
  dataRelPath: string;
}

// ── Helpers ───────────────────────────────────────────────────────────────────

function columnSize(col: SchemaColumn): number {
  switch (col.type) {
    case "image":
      return 80;
    case "rating":
      return 120;
    case "number":
      return 100;
    case "enum":
      return 130;
    case "tags":
      return 230;
    case "url":
      return 250;
    case "markdown":
      return 300;
    default:
      return 160;
  }
}

// Colour palette for the "type" enum column
const ENUM_COLORS: Record<string, { bg: string; color: string }> = {
  capsule: { bg: "#dcfce7", color: "#166534" },
  drip: { bg: "#fef9c3", color: "#854d0e" },
  espresso: { bg: "#fce7f3", color: "#9d174d" },
};

// Narrow AfterEditEvent union to a single-cell edit
function isSingleCellEdit(e: AfterEditEvent): e is BeforeSaveDataDetails {
  return "prop" in e && "rowIndex" in e;
}

// Coerce an edited value to the JSON type its column expects, so numbers and
// ratings land in data.jsonc as JSON numbers (not strings) and similar for
// any other non-text type the editor hands back as a string.
function coerceValue(col: SchemaColumn, raw: unknown): unknown {
  switch (col.type) {
    case "number":
    case "rating": {
      if (raw === "" || raw === null || raw === undefined) return null;
      const num = typeof raw === "number" ? raw : Number(raw);
      return Number.isFinite(num) ? num : null;
    }
    default:
      return raw;
  }
}

// Empty value for a column type, used both to clear a cell (F07) and to seed
// a freshly appended row (F13).
function emptyValueFor(col: SchemaColumn): unknown {
  switch (col.type) {
    case "number":
    case "rating":
    case "image":
      return null;
    case "tags":
      return [];
    default:
      return "";
  }
}

function nextRowId(rows: Row[]): string {
  let max = 0;
  for (const row of rows) {
    const num = Number(row.id);
    if (Number.isFinite(num) && num > max) max = num;
  }
  return String(max + 1).padStart(4, "0");
}

function buildBlankRow(columns: SchemaColumn[], id: string): Row {
  const row: Row = { id };
  for (const col of columns) {
    row[col.key] = emptyValueFor(col);
  }
  return row;
}

// ── Column builder ────────────────────────────────────────────────────────────
//
// RevoGrid cell templates use Stencil's hyperscript h(), NOT React.createElement.
// This means rich HTML — images, chips, rendered markdown — renders natively
// inside every cell without an overlay or editor, unlike Glide's canvas approach.

function buildColumn(col: SchemaColumn): ColumnRegular {
  const base: ColumnRegular = {
    prop: col.key,
    name: col.label,
    size: columnSize(col),
    sortable: true,
    filter: "rgString",
  };

  switch (col.type) {
    // ── image ──────────────────────────────────────────────────────────────
    case "image":
      return {
        ...base,
        readonly: true,
        filter: false,
        cellTemplate(h, { model, prop }) {
          const src = resolveImageUrl(String(model[prop as string] ?? ""));
          if (!src) return h("span", { style: { color: "#9ca3af" } }, "—");
          return h("img", {
            src,
            alt: "",
            style: {
              height: "38px",
              width: "38px",
              objectFit: "cover",
              borderRadius: "4px",
              display: "block",
            },
          });
        },
      };

    // ── tags ───────────────────────────────────────────────────────────────
    case "tags":
      return {
        ...base,
        // No built-in array editor in RevoGrid — read-only display; noted as a gap
        readonly: true,
        cellTemplate(h, { model, prop }) {
          const tags = Array.isArray(model[prop as string])
            ? (model[prop as string] as string[])
            : [];
          if (tags.length === 0) {
            return h("span", { style: { color: "#9ca3af" } }, "—");
          }
          return h(
            "div",
            {
              style: {
                display: "flex",
                gap: "4px",
                flexWrap: "wrap",
                alignItems: "center",
                padding: "2px 0",
              },
            },
            // Pass as array (h overload: h(sel, data, Array<VNode>))
            tags.map((tag) =>
              h(
                "span",
                {
                  style: {
                    background: "#e0e7ff",
                    color: "#3730a3",
                    padding: "1px 8px",
                    borderRadius: "9999px",
                    fontSize: "11px",
                    fontWeight: "500",
                    whiteSpace: "nowrap",
                  },
                },
                tag
              )
            )
          );
        },
      };

    // ── enum ───────────────────────────────────────────────────────────────
    case "enum":
      return {
        ...base,
        cellTemplate(h, { model, prop }) {
          const val = String(model[prop as string] ?? "");
          if (!val) return h("span", { style: { color: "#9ca3af" } }, "—");
          const colors = ENUM_COLORS[val] ?? {
            bg: "#f3f4f6",
            color: "#374151",
          };
          return h(
            "span",
            {
              style: {
                background: colors.bg,
                color: colors.color,
                padding: "2px 10px",
                borderRadius: "9999px",
                fontSize: "11px",
                fontWeight: "600",
                textTransform: "capitalize",
              },
            },
            val
          );
        },
      };

    // ── rating ─────────────────────────────────────────────────────────────
    case "rating":
      return {
        ...base,
        filter: false,
        cellTemplate(h, { model, prop }) {
          const raw = model[prop as string];
          const val = typeof raw === "number" ? raw : Number(raw) || 0;
          const max = col.max ?? 5;
          const filled = Math.min(Math.max(val, 0), max);
          return h(
            "span",
            {
              style: {
                color: "#f59e0b",
                fontSize: "15px",
                letterSpacing: "1px",
              },
            },
            "★".repeat(filled) + "☆".repeat(max - filled)
          );
        },
      };

    // ── markdown ───────────────────────────────────────────────────────────
    // RevoGrid renders real HTML in the cell — unlike Glide which strips to
    // plain text. This is a key advantage for rendered markdown.
    case "markdown":
      return {
        ...base,
        cellTemplate(h, { model, prop }) {
          const raw = String(model[prop as string] ?? "");
          // marked.parse is synchronous by default in marked v9+
          const html = marked.parse(raw) as string;
          return h("div", {
            class: "cell-markdown",
            innerHTML: html,
            style: {
              fontSize: "12px",
              lineHeight: "1.5",
              overflow: "hidden",
              maxHeight: "42px",
            },
          });
        },
      };

    // ── url ────────────────────────────────────────────────────────────────
    case "url":
      return {
        ...base,
        cellTemplate(h, { model, prop }) {
          const url = String(model[prop as string] ?? "");
          if (!url) return h("span", { style: { color: "#9ca3af" } }, "—");
          return h(
            "a",
            {
              href: url,
              target: "_blank",
              rel: "noopener noreferrer",
              style: {
                color: "#6366f1",
                textDecoration: "underline",
                fontSize: "12px",
                overflow: "hidden",
                textOverflow: "ellipsis",
                whiteSpace: "nowrap",
                display: "block",
              },
              onClick: (e: Event) => e.stopPropagation(),
            },
            url
          );
        },
      };

    // ── number ─────────────────────────────────────────────────────────────
    case "number":
      return {
        ...base,
        filter: "rgNumber",
        cellTemplate(h, { model, prop }) {
          const val = model[prop as string];
          if (val == null)
            return h("span", { style: { color: "#9ca3af" } }, "—");
          const display = String(val) + (col.unit ? ` ${col.unit}` : "");
          return h(
            "span",
            {
              style: {
                display: "block",
                textAlign: "right",
                paddingRight: "8px",
              },
            },
            display
          );
        },
      };

    // ── text (default) ─────────────────────────────────────────────────────
    default:
      return base;
  }
}

// ── Component ─────────────────────────────────────────────────────────────────

export default function RevoTable({
  initialSchemaRaw,
  initialDataRaw,
  dataRelPath,
}: Props) {
  const [schema] = useState<TableSchema>(() => parseSchema(initialSchemaRaw));
  // Start empty — WS pull on mount fills rows within milliseconds.
  const [rows, setRows] = useState<Row[]>([]);

  // Last-known raw JSONC text; used for surgical writes that preserve comments.
  const rawDataRef = useRef<string>("");

  // Underlying web component instance — needed to read the live multi-cell
  // selection (`getSelectedRange`/`getVisibleSource`/`getColumns`) for range
  // operations RevoGrid doesn't expose through the `afteredit` event (F07).
  const gridRef = useRef<HTMLRevoGridElement | null>(null);

  // Stable column definitions derived from schema (schema doesn't change at runtime)
  // Memoize column definitions so RevoGrid gets the same array reference across
  // renders that only change `rows`. Without this, every setRows() call creates
  // new column objects → RevoGrid interprets them as a column config change →
  // sort/filter state resets. schema never changes after mount, so this memo
  // effectively runs once.
  const columns = useMemo<ColumnRegular[]>(
    () => schema.columns.map(buildColumn),
    [schema]
  );

  // ── Two-way sync ──────────────────────────────────────────────────────────
  useEffect(() => {
    const unsub = subscribeToFileChanges(({ path: changedPath, content }) => {
      if (changedPath !== dataRelPath) return;
      // Content-equality guard suppresses echo if the server-side guard is bypassed.
      if (content === rawDataRef.current) return;
      rawDataRef.current = content;
      // New array reference triggers RevoGrid re-render without a full reload;
      // filters, sort, and scroll position are preserved by RevoGrid's internal state.
      setRows(parseData(content));
    });

    // Request current file content via WS (avoids Vite's SPA fallback on HTTP).
    requestFile(dataRelPath);

    return unsub;
  }, [dataRelPath]);

  // ── Persist raw JSONC + reflect into grid state ───────────────────────────
  // Shared by cell edits, row clears, and row add/remove: applies the new raw
  // text optimistically, saves to disk, and reverts both on failure. Surgical
  // edits (via `modify`/`applyEdits` at each call site) mean only the touched
  // characters change — comments and formatting are fully preserved (§7).
  const persist = useCallback(
    (updatedRaw: string, updateRows: (prev: Row[]) => Row[]) => {
      const prevRaw = rawDataRef.current;
      // Stamp BEFORE the async save so the echo guard sees it even if the
      // watcher fires before the HTTP response arrives.
      rawDataRef.current = updatedRaw;
      setRows(updateRows);

      saveFile(dataRelPath, updatedRaw).catch((err) => {
        console.error("[revogrid] save failed:", err);
        rawDataRef.current = prevRaw;
        setRows(parseData(prevRaw));
      });
    },
    [dataRelPath]
  );

  // A single cell write, as a (row, prop, value) triple ready for a surgical edit.
  type CellWrite = { rowIndex: number; propKey: string; val: unknown };

  // Writes one or more cells to disk and grid state as a single batch — each
  // cell gets its own surgical `modify` (chained through the running raw text),
  // so a multi-cell range edit lands as one optimistic update + one disk write
  // rather than racing each other. Used by inline edits, range edits/clears
  // (F01/F06), and the Delete/Backspace clear-cell handler (F07).
  const writeCells = useCallback(
    (writes: CellWrite[]) => {
      if (writes.length === 0) return;
      let raw = rawDataRef.current;
      for (const { rowIndex, propKey, val } of writes) {
        raw = applyEdits(raw, modify(raw, [rowIndex, propKey], val, {}));
      }
      const updatedRaw = raw;
      persist(updatedRaw, (prev) => {
        const next = [...prev];
        for (const { rowIndex, propKey, val } of writes) {
          next[rowIndex] = { ...next[rowIndex], [propKey]: val };
        }
        return next;
      });
    },
    [persist]
  );

  // ── Cell edit → disk ──────────────────────────────────────────────────────
  const handleAfteredit = useCallback(
    (e: RevoGridCustomEvent<AfterEditEvent>) => {
      const detail = e.detail;
      const writes: CellWrite[] = [];

      if (isSingleCellEdit(detail)) {
        const propKey = String(detail.prop);
        const col = schema.columns.find((c) => c.key === propKey);
        // Coerce by column type so numbers/ratings land as JSON numbers, not
        // strings handed back verbatim by the text-input editor.
        writes.push({
          rowIndex: detail.rowIndex,
          propKey,
          val: col ? coerceValue(col, detail.val) : detail.val,
        });
      } else {
        // Range edit (fill/paste/clear): `data` maps row index → changed props
        // by column key, and `models` gives the underlying row objects — using
        // `model.id` to resolve each to its position in `rows` means sort/filter
        // order never has to match the raw `data.jsonc` row order.
        for (const [key, changedProps] of Object.entries(detail.data)) {
          const model = detail.models[Number(key)] as Row | undefined;
          if (!model) continue;
          const rowIndex = rows.findIndex((row) => row.id === model.id);
          if (rowIndex === -1) continue;

          for (const [propKey, val] of Object.entries(changedProps)) {
            const col = schema.columns.find((c) => c.key === propKey);
            writes.push({ rowIndex, propKey, val: col ? coerceValue(col, val) : val });
          }
        }
      }

      writeCells(writes);
    },
    [schema, rows, writeCells]
  );

  // ── Track focused cell (for Delete/Backspace and the row-delete button) ───
  const [focusedCell, setFocusedCell] = useState<{
    rowId: unknown;
    column: ColumnRegular;
  } | null>(null);

  const handleAfterFocus = useCallback(
    (e: RevoGridCustomEvent<FocusAfterRenderEvent>) => {
      const { model, column } = e.detail;
      if (!model || !column) {
        setFocusedCell(null);
        return;
      }
      setFocusedCell({ rowId: (model as Row).id, column });
    },
    []
  );

  // Delete/Backspace on `image`/`tags` cells clears them to null/[] across the
  // *entire* selected range — these are read-only display-only cell types with
  // no built-in array/photo editor, so RevoGrid's own range-clear walks past
  // them (it skips `readonly` columns entirely; only the focused cell's own
  // single-cell path reaches `writeCell` otherwise — RevoGrid gap, F07).
  // `getSelectedRange`/`getVisibleSource`/`getColumns` reflect the *visual*
  // (sorted/filtered/reordered) row & column order, so we resolve each back to
  // its stable `rows` index via the row's `id`, same as the focus tracking above.
  const handleKeyDown = useCallback(
    (ev: React.KeyboardEvent<HTMLDivElement>) => {
      if (ev.key !== "Delete" && ev.key !== "Backspace") return;
      const grid = gridRef.current;
      if (!grid) return;

      void (async () => {
        const range = await grid.getSelectedRange();
        if (!range) return;

        const [visibleRows, visibleCols] = await Promise.all([
          grid.getVisibleSource("rgRow"),
          grid.getColumns(),
        ]);

        const writes: CellWrite[] = [];
        for (let y = range.y; y <= range.y1; y++) {
          const model = visibleRows[y] as Row | undefined;
          if (!model) continue;
          const rowIndex = rows.findIndex((row) => row.id === model.id);
          if (rowIndex === -1) continue;

          for (let x = range.x; x <= range.x1; x++) {
            const prop = visibleCols[x]?.prop;
            const col = prop == null ? undefined : schema.columns.find((c) => c.key === String(prop));
            if (!col || (col.type !== "image" && col.type !== "tags")) continue;
            writes.push({ rowIndex, propKey: col.key, val: emptyValueFor(col) });
          }
        }
        writeCells(writes);
      })();
    },
    [rows, schema, writeCells]
  );

  // ── Add / remove rows ─────────────────────────────────────────────────────
  const handleAddRow = useCallback(() => {
    const row = buildBlankRow(schema.columns, nextRowId(rows));
    const edits = modify(rawDataRef.current, [rows.length], row, {
      isArrayInsertion: true,
    });
    const updatedRaw = applyEdits(rawDataRef.current, edits);
    persist(updatedRaw, (prev) => [...prev, row]);
  }, [rows, schema, persist]);

  const handleDeleteRow = useCallback(() => {
    if (!focusedCell) return;
    const rowIndex = rows.findIndex((row) => row.id === focusedCell.rowId);
    if (rowIndex === -1) return;

    // `value: undefined` tells jsonc-parser to remove the array element.
    const edits = modify(rawDataRef.current, [rowIndex], undefined, {});
    const updatedRaw = applyEdits(rawDataRef.current, edits);
    persist(updatedRaw, (prev) => prev.filter((_, i) => i !== rowIndex));
    setFocusedCell(null);
  }, [focusedCell, rows, persist]);

  return (
    <div
      className="flex-1 flex flex-col overflow-hidden"
      style={{ minHeight: 0 }}
      onKeyDown={handleKeyDown}
    >
      <div className="flex items-center gap-2 px-3 py-1.5 border-b border-gray-200 bg-gray-50 shrink-0">
        <button
          type="button"
          onClick={handleAddRow}
          className="text-xs font-medium text-gray-700 bg-white border border-gray-300 rounded px-2.5 py-1 hover:bg-gray-100"
        >
          + Add row
        </button>
        <button
          type="button"
          onClick={handleDeleteRow}
          disabled={!focusedCell}
          className="text-xs font-medium text-gray-700 bg-white border border-gray-300 rounded px-2.5 py-1 hover:bg-gray-100 disabled:opacity-40 disabled:cursor-not-allowed"
        >
          Delete row
        </button>
      </div>
      <div className="flex-1 overflow-hidden" style={{ minHeight: 0 }}>
        <RevoGrid
          ref={gridRef}
          columns={columns}
          source={rows}
          // ── Built-in features exercised (§8 "lean on built-ins") ─────────
          filter={true} // filter row per column (plugin built in)
          resize={true} // drag-to-resize column widths
          canMoveColumns={true} // drag-to-reorder columns
          range={true} // multi-cell area select + copy/paste (Excel/Sheets TSV)
          rowHeaders={true} // row number gutter
          theme="compact"
          // ─────────────────────────────────────────────────────────────────
          onAfteredit={handleAfteredit}
          onAfterfocus={handleAfterFocus}
          style={{ height: "100%", width: "100%" }}
        />
      </div>
    </div>
  );
}
