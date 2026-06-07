import React, { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { RevoGrid } from "@revolist/react-datagrid";
import type {
  ColumnRegular,
  AfterEditEvent,
  BeforeSaveDataDetails,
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
    case "image":    return 80;
    case "rating":   return 120;
    case "number":   return 100;
    case "enum":     return 130;
    case "tags":     return 230;
    case "url":      return 250;
    case "markdown": return 300;
    default:         return 160;
  }
}

// Colour palette for the "type" enum column
const ENUM_COLORS: Record<string, { bg: string; color: string }> = {
  capsule:  { bg: "#dcfce7", color: "#166534" },
  drip:     { bg: "#fef9c3", color: "#854d0e" },
  espresso: { bg: "#fce7f3", color: "#9d174d" },
};

// Narrow AfterEditEvent union to a single-cell edit
function isSingleCellEdit(e: AfterEditEvent): e is BeforeSaveDataDetails {
  return "prop" in e && "rowIndex" in e;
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
          const colors = ENUM_COLORS[val] ?? { bg: "#f3f4f6", color: "#374151" };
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
            { style: { color: "#f59e0b", fontSize: "15px", letterSpacing: "1px" } },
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
          if (val == null) return h("span", { style: { color: "#9ca3af" } }, "—");
          const display = String(val) + (col.unit ? ` ${col.unit}` : "");
          return h(
            "span",
            { style: { display: "block", textAlign: "right", paddingRight: "8px" } },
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

export default function RevoTable({ initialSchemaRaw, initialDataRaw, dataRelPath }: Props) {
  const [schema] = useState<TableSchema>(() => parseSchema(initialSchemaRaw));
  // Start empty — WS pull on mount fills rows within milliseconds.
  const [rows, setRows] = useState<Row[]>([]);

  // Last-known raw JSONC text; used for surgical writes that preserve comments.
  const rawDataRef = useRef<string>("");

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

  // ── Cell edit → disk ──────────────────────────────────────────────────────
  const handleAfteredit = useCallback(
    (e: RevoGridCustomEvent<AfterEditEvent>) => {
      const detail = e.detail;

      // AfterEditEvent is a union; only handle single-cell edits here.
      // Range edits (BeforeRangeSaveDataDetails) contain a `data` map — skip.
      if (!isSingleCellEdit(detail)) return;

      const { prop, rowIndex, val } = detail;
      const propKey = String(prop);

      // Surgical JSONC edit — only the touched characters change; comments and
      // formatting are fully preserved (satisfies §7 "never reformat the file").
      const edits = modify(rawDataRef.current, [rowIndex, propKey], val, {});
      const updatedRaw = applyEdits(rawDataRef.current, edits);

      const prevRaw = rawDataRef.current;
      // Stamp BEFORE the async save so the echo guard sees it even if the watcher
      // fires before the HTTP response arrives.
      rawDataRef.current = updatedRaw;

      // Optimistic UI update — keep row in sync with what the editor just set.
      setRows((prev) => {
        const next = [...prev];
        next[rowIndex] = { ...next[rowIndex], [propKey]: val };
        return next;
      });

      // Fire-and-forget — revert both rawDataRef and rows on failure.
      saveFile(dataRelPath, updatedRaw).catch((err) => {
        console.error("[revogrid] save failed:", err);
        rawDataRef.current = prevRaw;
        setRows(parseData(prevRaw));
      });
    },
    [dataRelPath]
  );

  return (
    <div className="flex-1 overflow-hidden" style={{ minHeight: 0 }}>
      <RevoGrid
        columns={columns}
        source={rows}
        // ── Built-in features exercised (§8 "lean on built-ins") ─────────
        filter={true}        // filter row per column (plugin built in)
        resize={true}        // drag-to-resize column widths
        canMoveColumns={true} // drag-to-reorder columns
        rowHeaders={true}    // row number gutter
        theme="compact"
        // ─────────────────────────────────────────────────────────────────
        onAfteredit={handleAfteredit}
        style={{ height: "100%", width: "100%" }}
      />
    </div>
  );
}
