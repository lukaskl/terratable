import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import type { ColumnRegular } from "@revolist/react-datagrid";
import { applyEdits, modify } from "jsonc-parser";
import {
  requestFile,
  saveFile,
  subscribeToFileChanges,
} from "@workspace/file-sync/client";
import { parseData } from "../parseTable.js";
import { buildColumn } from "../columns/buildColumn.js";
import { buildBlankRow, nextRowId } from "../lib/rows.js";
import type { CellWrite } from "../lib/cellWrites.js";
import type { Row, TableSchema } from "../types.js";

/**
 * Owns the table's data lifecycle: the live rows, the last-known raw JSONC
 * (for surgical, comment-preserving writes), the two-way file-sync wiring, and
 * the optimistic persist/revert primitive that every mutation flows through.
 */
export function useTableData(schema: TableSchema, dataRelPath: string) {
  // Start empty — WS pull on mount fills rows within milliseconds.
  const [rows, setRows] = useState<Row[]>([]);

  // Last-known raw JSONC text; used for surgical writes that preserve comments.
  const rawDataRef = useRef<string>("");

  // Stable column definitions derived from schema (schema doesn't change at runtime).
  // Memoize so RevoGrid gets the same array reference across renders that only
  // change `rows`. Without this, every setRows() creates new column objects →
  // RevoGrid reads them as a column config change → sort/filter state resets.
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
  // Applies the new raw text optimistically, saves to disk, and reverts both on
  // failure. Surgical edits (via `modify`/`applyEdits` at each call site) mean
  // only the touched characters change — comments and formatting are preserved.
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

  // Writes one or more cells to disk and grid state as a single batch — each
  // cell gets its own surgical `modify` (chained through the running raw text),
  // so a multi-cell range edit lands as one optimistic update + one disk write
  // rather than racing each other.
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

  // ── Add / remove rows ─────────────────────────────────────────────────────
  const addRow = useCallback(() => {
    const row = buildBlankRow(schema.columns, nextRowId(rows));
    const edits = modify(rawDataRef.current, [rows.length], row, {
      isArrayInsertion: true,
    });
    const updatedRaw = applyEdits(rawDataRef.current, edits);
    persist(updatedRaw, (prev) => [...prev, row]);
  }, [rows, schema, persist]);

  const deleteRow = useCallback(
    (rowId: unknown) => {
      const rowIndex = rows.findIndex((row) => row.id === rowId);
      if (rowIndex === -1) return;

      // `value: undefined` tells jsonc-parser to remove the array element.
      const edits = modify(rawDataRef.current, [rowIndex], undefined, {});
      const updatedRaw = applyEdits(rawDataRef.current, edits);
      persist(updatedRaw, (prev) => prev.filter((_, i) => i !== rowIndex));
    },
    [rows, persist]
  );

  return { rows, columns, writeCells, addRow, deleteRow };
}
