import React, { useCallback, useEffect, useRef, useState } from "react";
import DataEditor, {
  type GridCell,
  type GridColumn,
  type Item,
  type EditableGridCell,
  GridCellKind,
  type ImageCell,
  type TextCell,
  type NumberCell,
  type UriCell,
  type BubbleCell,
} from "@glideapps/glide-data-grid";
import "@glideapps/glide-data-grid/dist/index.css";
import { modify, applyEdits } from "jsonc-parser";
import { resolveImageUrl, saveFile, requestFile, subscribeToFileChanges } from "@terratable/file-sync/client";
import { parseSchema, parseData } from "./parseTable.js";
import type { SchemaColumn, Row, TableSchema } from "./types.js";

interface Props {
  initialSchemaRaw: string;
  initialDataRaw: string;
  /** Relative path to data.jsonc, e.g. "data.jsonc" */
  dataRelPath: string;
}

function columnWidth(col: SchemaColumn): number {
  switch (col.type) {
    case "image":    return 80;
    case "rating":   return 110;
    case "number":   return 90;
    case "enum":     return 120;
    case "tags":     return 200;
    case "url":      return 220;
    case "markdown": return 300;
    default:         return 160;
  }
}

function toGlideColumn(col: SchemaColumn): GridColumn {
  return {
    title: col.label,
    id: col.key,
    width: columnWidth(col),
    grow: col.type === "markdown" || col.type === "text" ? 1 : undefined,
  };
}

function buildCell(col: SchemaColumn, value: unknown): GridCell {
  switch (col.type) {
    case "image": {
      const src = resolveImageUrl(String(value ?? ""));
      const cell: ImageCell = {
        kind: GridCellKind.Image,
        data: src ? [src] : [],
        allowOverlay: true,
        displayData: src ? [src] : [],
      };
      return cell;
    }
    case "number": {
      const num = typeof value === "number" ? value : Number(value) || 0;
      const cell: NumberCell = {
        kind: GridCellKind.Number,
        data: num,
        allowOverlay: true,
        displayData: value != null ? String(value) + (col.unit ? ` ${col.unit}` : "") : "",
      };
      return cell;
    }
    case "url": {
      const cell: UriCell = {
        kind: GridCellKind.Uri,
        data: String(value ?? ""),
        allowOverlay: true,
      };
      return cell;
    }
    case "tags": {
      // BubbleCell has no built-in overlay editor — read-only display
      const tags = Array.isArray(value) ? (value as string[]) : [];
      const cell: BubbleCell = {
        kind: GridCellKind.Bubble,
        data: tags,
        allowOverlay: false,
      };
      return cell;
    }
    case "enum":
    case "rating": {
      const stars = col.type === "rating"
        ? typeof value === "number" ? value : Number(value) || 0
        : null;
      const display = stars !== null
        ? "★".repeat(Math.min(stars, col.max ?? 5)) + "☆".repeat(Math.max(0, (col.max ?? 5) - stars))
        : String(value ?? "");
      const cell: TextCell = {
        kind: GridCellKind.Text,
        data: String(value ?? ""),
        allowOverlay: true,
        displayData: display,
      };
      return cell;
    }
    case "markdown": {
      const raw = String(value ?? "");
      const plain = raw
        .replace(/#{1,6}\s/g, "")
        .replace(/(\*\*|__)(.*?)\1/g, "$2")
        .replace(/(\*|_)(.*?)\1/g, "$2")
        .replace(/`([^`]+)`/g, "$1")
        .replace(/\n/g, " ");
      const cell: TextCell = {
        kind: GridCellKind.Text,
        data: raw,
        allowOverlay: true,
        displayData: plain,
      };
      return cell;
    }
    default: {
      const cell: TextCell = {
        kind: GridCellKind.Text,
        data: String(value ?? ""),
        allowOverlay: true,
        displayData: String(value ?? ""),
      };
      return cell;
    }
  }
}

// Injected by Vite define
declare const __DATA_REL_PATH__: string;
declare const __INITIAL_SCHEMA__: string;
declare const __INITIAL_DATA__: string;

export default function GlideTable({ initialSchemaRaw, initialDataRaw, dataRelPath }: Props) {
  const [schema, setSchema] = useState<TableSchema>(() => parseSchema(initialSchemaRaw));
  // Start empty — the WS "file:request" response populates rows within
  // milliseconds. This avoids flashing stale __INITIAL_DATA__ on refresh.
  const [rows, setRows] = useState<Row[]>([]);

  // rawDataRef holds the last-known raw JSONC text of data.jsonc.
  // Starts empty so the first WS response always passes the equality guard
  // and populates state, even if the file hasn't changed since server start.
  const rawDataRef = useRef<string>("");

  const columns: GridColumn[] = schema.columns.map(toGlideColumn);

  // ── sync: subscribe then immediately request current content ────────────
  // __INITIAL_DATA__ is baked at server-start and goes stale on any edit.
  // We subscribe first so the response is captured, then send a "file:request"
  // WS message — the server responds with a "file:changed" event carrying the
  // current on-disk content. Uses WebSocket (not HTTP) to avoid Vite's
  // SPA-fallback intercepting plain GET requests and returning index.html.
  useEffect(() => {
    const unsub = subscribeToFileChanges(({ path: changedPath, content }) => {
      if (changedPath !== dataRelPath) return;
      // Content-equality guard: suppresses our own echo if the server-side
      // echo guard is ever bypassed.
      if (content === rawDataRef.current) return;
      rawDataRef.current = content;
      setRows(parseData(content));
    });

    // Request the current file content — response arrives as file:changed above
    requestFile(dataRelPath);

    return unsub;
  }, [dataRelPath]);

  // ── Glide cell getter ────────────────────────────────────────────────────
  const getCellContent = useCallback(
    ([col, row]: Item): GridCell => {
      const colDef = schema.columns[col];
      if (!colDef) return { kind: GridCellKind.Text, data: "", displayData: "", allowOverlay: false };
      const rowData = rows[row];
      if (!rowData) return { kind: GridCellKind.Text, data: "", displayData: "", allowOverlay: false };
      return buildCell(colDef, rowData[colDef.key]);
    },
    [schema.columns, rows]
  );

  // ── browser → disk edit ──────────────────────────────────────────────────
  // MUST be synchronous — Glide does not await this callback.
  // We compute the updated JSONC and stamp rawDataRef synchronously so the
  // subscription echo-guard sees it even if the watcher fires before the
  // HTTP save response arrives.
  const onCellEdited = useCallback(
    ([col, row]: Item, newCell: EditableGridCell) => {
      const colDef = schema.columns[col];
      if (!colDef) return;

      let newValue: unknown;
      switch (newCell.kind) {
        case GridCellKind.Text:
          newValue = colDef.type === "rating"
            ? Number((newCell as TextCell).data) || 0
            : (newCell as TextCell).data;
          break;
        case GridCellKind.Number:
          newValue = (newCell as NumberCell).data;
          break;
        case GridCellKind.Uri:
          newValue = (newCell as UriCell).data;
          break;
        case GridCellKind.Image:
          newValue = (newCell as ImageCell).data[0] ?? "";
          break;
        default:
          return; // BubbleCell has allowOverlay:false so this is unreachable for tags
      }

      // Compute updated JSONC synchronously (preserves comments & formatting)
      const edits = modify(rawDataRef.current, [row, colDef.key], newValue, {});
      const updatedRaw = applyEdits(rawDataRef.current, edits);

      // Stamp rawDataRef BEFORE the async save so the echo guard works
      const prevRaw = rawDataRef.current;
      rawDataRef.current = updatedRaw;

      // Optimistic UI update
      setRows((prev) => {
        const next = [...prev];
        next[row] = { ...next[row], [colDef.key]: newValue };
        return next;
      });

      // Fire-and-forget save — revert on failure
      saveFile(dataRelPath, updatedRaw).catch((err) => {
        console.error("[glide] save failed:", err);
        rawDataRef.current = prevRaw;
        setRows((prev) => {
          const next = [...prev];
          next[row] = parseData(prevRaw)[row] ?? next[row];
          return next;
        });
      });
    },
    [schema.columns, dataRelPath]
  );

  return (
    <div className="flex-1 overflow-hidden">
      <DataEditor
        getCellContent={getCellContent}
        columns={columns}
        rows={rows.length}
        onCellEdited={onCellEdited}
        width="100%"
        height="100%"
        rowMarkers="number"
        smoothScrollX
        smoothScrollY
        columnSelect="multi"
        rowSelect="multi"
        rangeSelect="multi-cell"
        keybindings={{ search: true }}
        getCellsForSelection={true}
        onColumnMoved={(from, to) => {
          setSchema((prev) => {
            const cols = [...prev.columns];
            const [moved] = cols.splice(from, 1);
            cols.splice(to, 0, moved);
            return { ...prev, columns: cols };
          });
        }}
        onColumnResize={(_col, _newWidth) => {
          // Glide handles visual resize internally
        }}
        theme={{
          accentColor: "#6366f1",
          accentLight: "#eef2ff",
          textDark: "#111827",
          textMedium: "#6b7280",
          textLight: "#9ca3af",
          textBubble: "#111827",
          bgIconHeader: "#f3f4f6",
          fgIconHeader: "#374151",
          textHeader: "#111827",
          textHeaderSelected: "#ffffff",
          bgCell: "#ffffff",
          bgCellMedium: "#f9fafb",
          bgHeader: "#f3f4f6",
          bgHeaderHasFocus: "#e5e7eb",
          bgHeaderHovered: "#e5e7eb",
          bgBubble: "#e0e7ff",
          bgBubbleSelected: "#c7d2fe",
          bgSearchResult: "#fef3c7",
          borderColor: "#e5e7eb",
          horizontalBorderColor: "#e5e7eb",
          drilldownBorder: "rgba(0,0,0,0)",
          linkColor: "#6366f1",
          cellHorizontalPadding: 10,
          cellVerticalPadding: 5,
          headerIconSize: 16,
          editorFontSize: "13px",
          headerFontStyle: "600 13px Inter, system-ui, sans-serif",
          markerFontStyle: "11px Inter, system-ui, sans-serif",
          fontFamily: "Inter, system-ui, sans-serif",
        }}
      />
    </div>
  );
}
