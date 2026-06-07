import React, { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { AgGridReact } from "ag-grid-react";
import {
  ClientSideRowModelModule,
  ModuleRegistry,
  type ColDef,
  type CellValueChangedEvent,
  type ICellRendererParams,
  type ValueFormatterParams,
  type ValueParserParams,
} from "ag-grid-community";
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

// Register the client-side row model (enables sorting, filtering, editing, etc.)
ModuleRegistry.registerModules([ClientSideRowModelModule]);

// ── Types ─────────────────────────────────────────────────────────────────────

interface Props {
  initialSchemaRaw: string;
  initialDataRaw: string;
  /** Relative path to data.jsonc (e.g. "data.jsonc"), used on the WS wire. */
  dataRelPath: string;
}

// ── Cell renderers (React components) ────────────────────────────────────────
//
// AG Grid Community supports arbitrary React in cellRenderer — no h() hyperscript
// needed. This is a key advantage over RevoGrid's Stencil-based template system.

function ImageCellRenderer({ value }: ICellRendererParams) {
  const src = value ? resolveImageUrl(String(value)) : null;
  if (!src) return <span className="text-gray-400 text-xs">—</span>;
  return (
    <img
      src={src}
      alt=""
      style={{
        height: "38px",
        width: "38px",
        objectFit: "cover",
        borderRadius: "4px",
        display: "block",
      }}
    />
  );
}

const ENUM_COLORS: Record<string, { bg: string; color: string }> = {
  capsule:  { bg: "#dcfce7", color: "#166534" },
  drip:     { bg: "#fef9c3", color: "#854d0e" },
  espresso: { bg: "#fce7f3", color: "#9d174d" },
};

function EnumCellRenderer({ value }: ICellRendererParams) {
  if (!value) return <span className="text-gray-400 text-xs">—</span>;
  const val = String(value);
  const colors = ENUM_COLORS[val] ?? { bg: "#f3f4f6", color: "#374151" };
  return (
    <span
      style={{
        background: colors.bg,
        color: colors.color,
        padding: "2px 10px",
        borderRadius: "9999px",
        fontSize: "11px",
        fontWeight: 600,
        textTransform: "capitalize",
        whiteSpace: "nowrap",
      }}
    >
      {val}
    </span>
  );
}

function TagsCellRenderer({ value }: ICellRendererParams) {
  const tags = Array.isArray(value) ? (value as string[]) : [];
  if (tags.length === 0) return <span className="text-gray-400 text-xs">—</span>;
  return (
    <div style={{ display: "flex", gap: "4px", flexWrap: "wrap", alignItems: "center", padding: "2px 0" }}>
      {tags.map((tag) => (
        <span
          key={tag}
          style={{
            background: "#e0e7ff",
            color: "#3730a3",
            padding: "1px 8px",
            borderRadius: "9999px",
            fontSize: "11px",
            fontWeight: 500,
            whiteSpace: "nowrap",
          }}
        >
          {tag}
        </span>
      ))}
    </div>
  );
}

function makeRatingRenderer(max: number) {
  return function RatingCellRenderer({ value }: ICellRendererParams) {
    const val = typeof value === "number" ? value : Number(value) || 0;
    const filled = Math.min(Math.max(val, 0), max);
    return (
      <span style={{ color: "#f59e0b", fontSize: "15px", letterSpacing: "1px" }}>
        {"★".repeat(filled)}{"☆".repeat(max - filled)}
      </span>
    );
  };
}

function MarkdownCellRenderer({ value }: ICellRendererParams) {
  const raw = value ? String(value) : "";
  // AG Grid uses React — we can render real HTML via dangerouslySetInnerHTML.
  // This is a key advantage over Glide (canvas, no real HTML in resting cells).
  const html = marked.parse(raw) as string;
  return (
    <div
      className="cell-markdown"
      dangerouslySetInnerHTML={{ __html: html }}
      style={{ fontSize: "12px", lineHeight: "1.5", overflow: "hidden", maxHeight: "42px" }}
    />
  );
}

function UrlCellRenderer({ value }: ICellRendererParams) {
  if (!value) return <span className="text-gray-400 text-xs">—</span>;
  const url = String(value);
  return (
    <a
      href={url}
      target="_blank"
      rel="noopener noreferrer"
      onClick={(e) => e.stopPropagation()}
      style={{
        color: "#6366f1",
        textDecoration: "underline",
        fontSize: "12px",
        overflow: "hidden",
        textOverflow: "ellipsis",
        whiteSpace: "nowrap",
        display: "block",
      }}
    >
      {url}
    </a>
  );
}

// ── Column builder ────────────────────────────────────────────────────────────

function columnWidth(col: SchemaColumn): number {
  switch (col.type) {
    case "image":    return 80;
    case "rating":   return 130;
    case "number":   return 110;
    case "enum":     return 140;
    case "tags":     return 240;
    case "url":      return 260;
    case "markdown": return 320;
    default:         return 160;
  }
}

function buildColDef(col: SchemaColumn): ColDef<Row> {
  const base: ColDef<Row> = {
    field: col.key,
    headerName: col.label,
    width: columnWidth(col),
    sortable: true,
    resizable: true,
    filter: "agTextColumnFilter",
    floatingFilter: true,
  };

  switch (col.type) {
    // ── image ──────────────────────────────────────────────────────────────
    case "image":
      return {
        ...base,
        editable: false,
        filter: false,
        floatingFilter: false,
        cellRenderer: ImageCellRenderer,
      };

    // ── enum ───────────────────────────────────────────────────────────────
    // agSetColumnFilter (checkbox dropdown) is Enterprise — use agTextColumnFilter
    // and note it as a gap. agSelectCellEditor is Community.
    case "enum":
      return {
        ...base,
        editable: true,
        cellRenderer: EnumCellRenderer,
        cellEditor: "agSelectCellEditor",
        cellEditorParams: { values: col.options ?? [] },
        // NOTE: agSetColumnFilter (enum/set filtering with checkboxes) is Enterprise.
        // Community alternative: agTextColumnFilter lets the user type the value.
        filter: "agTextColumnFilter",
      };

    // ── tags ───────────────────────────────────────────────────────────────
    case "tags":
      return {
        ...base,
        editable: false, // no built-in array editor — gap (noted in FINDINGS.md)
        cellRenderer: TagsCellRenderer,
        // Filter stringifies the array for matching — partial text search works
        filter: "agTextColumnFilter",
        valueFormatter: (p: ValueFormatterParams) =>
          Array.isArray(p.value) ? p.value.join(", ") : "",
      };

    // ── rating ─────────────────────────────────────────────────────────────
    case "rating":
      return {
        ...base,
        editable: true,
        filter: "agNumberColumnFilter",
        cellRenderer: makeRatingRenderer(col.max ?? 5),
        cellEditor: "agNumberCellEditor",
        valueParser: (p: ValueParserParams) => Number(p.newValue),
      };

    // ── markdown ───────────────────────────────────────────────────────────
    // AG Grid renders full React JSX in cellRenderer — actual HTML (bold, italic,
    // code) shows in every resting cell. Glide is canvas-only; this is a real edge.
    case "markdown":
      return {
        ...base,
        editable: true,
        cellRenderer: MarkdownCellRenderer,
      };

    // ── url ────────────────────────────────────────────────────────────────
    case "url":
      return {
        ...base,
        editable: true,
        cellRenderer: UrlCellRenderer,
      };

    // ── number ─────────────────────────────────────────────────────────────
    case "number":
      return {
        ...base,
        editable: true,
        filter: "agNumberColumnFilter",
        type: "numericColumn", // right-aligns header + cell
        cellEditor: "agNumberCellEditor",
        valueFormatter: (p: ValueFormatterParams) => {
          if (p.value == null) return "—";
          return col.unit ? `${p.value} ${col.unit}` : String(p.value);
        },
        valueParser: (p: ValueParserParams) => Number(p.newValue),
      };

    // ── text (default) ─────────────────────────────────────────────────────
    default:
      return { ...base, editable: true };
  }
}

// ── Component ─────────────────────────────────────────────────────────────────

export default function AgTable({ initialSchemaRaw, initialDataRaw, dataRelPath }: Props) {
  const [schema] = useState<TableSchema>(() => parseSchema(initialSchemaRaw));
  // Start empty — WS pull on mount fills rows within milliseconds.
  const [rows, setRows] = useState<Row[]>([]);

  // Last-known raw JSONC text; used for surgical writes that preserve comments.
  const rawDataRef = useRef<string>("");

  // Memoize colDefs so AG Grid sees the same array reference between renders
  // that only update rowData — prevents filter/sort state reset on data changes.
  const colDefs = useMemo<ColDef<Row>[]>(
    () => schema.columns.map(buildColDef),
    [schema]
  );

  // ── Two-way sync ──────────────────────────────────────────────────────────
  useEffect(() => {
    const unsub = subscribeToFileChanges(({ path: changedPath, content }) => {
      if (changedPath !== dataRelPath) return;
      // Content-equality guard — suppresses echo if timestamp guard is beaten.
      if (content === rawDataRef.current) return;
      rawDataRef.current = content;

      // AG Grid performs an incremental diff when getRowId is defined, so
      // calling setRows here does NOT reset filters/sort/selection — AG Grid
      // identifies added/updated/removed rows by ID and patches them in place.
      setRows(parseData(content));
    });

    requestFile(dataRelPath);
    return unsub;
  }, [dataRelPath]);

  // ── Cell edit → disk ──────────────────────────────────────────────────────
  const onCellValueChanged = useCallback(
    (e: CellValueChangedEvent<Row>) => {
      const rowIndex = e.node.rowIndex;
      const field = e.colDef.field;

      if (rowIndex == null || !field) return;

      const val = e.newValue;

      // Surgical JSONC edit — only the touched characters change; comments and
      // formatting are fully preserved (satisfies §7 "never reformat the file").
      const edits = modify(rawDataRef.current, [rowIndex, field], val, {});
      const updatedRaw = applyEdits(rawDataRef.current, edits);

      const prevRaw = rawDataRef.current;
      // Stamp BEFORE the async save so the echo guard sees it even if the watcher
      // fires before the HTTP response arrives.
      rawDataRef.current = updatedRaw;

      saveFile(dataRelPath, updatedRaw).catch((err) => {
        console.error("[ag-grid] save failed:", err);
        rawDataRef.current = prevRaw;
        setRows(parseData(prevRaw));
      });
    },
    [dataRelPath]
  );

  return (
    <div className="ag-theme-quartz flex-1" style={{ minHeight: 0, height: "100%", width: "100%" }}>
      <AgGridReact<Row>
        rowData={rows}
        columnDefs={colDefs}
        defaultColDef={{
          sortable: true,
          resizable: true,
          floatingFilter: true,
          filter: "agTextColumnFilter",
          // suppressMovable: false is the default — columns are reorderable
        }}
        rowHeight={50}
        // Animations help users track external sync updates visually
        animateRows={true}
        // rowSelection: single-row highlight in Community edition.
        // Range/multi-cell selection (Excel-style) is Enterprise — noted as gap.
        rowSelection="single"
        onCellValueChanged={onCellValueChanged}
        getRowId={(p) => String(p.data.id ?? p.data.name ?? "")}
      />
    </div>
  );
}

