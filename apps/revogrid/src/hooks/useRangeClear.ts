import { useCallback } from "react";
import type React from "react";
import { emptyValueFor } from "../lib/coerce.js";
import type { CellWrite } from "../lib/cellWrites.js";
import type { Row, TableSchema } from "../types.js";

interface UseRangeClearOptions {
  gridRef: React.RefObject<HTMLRevoGridElement | null>;
  rows: Row[];
  schema: TableSchema;
  writeCells: (writes: CellWrite[]) => void;
}

/**
 * Delete/Backspace on `image`/`tags` cells clears them to null/[] across the
 * *entire* selected range — these are read-only display-only cell types with no
 * built-in array/photo editor, so RevoGrid's own range-clear walks past them (it
 * skips `readonly` columns entirely; only the focused cell's single-cell path
 * reaches a write otherwise — RevoGrid gap, F07).
 *
 * `getSelectedRange`/`getVisibleSource`/`getColumns` reflect the *visual*
 * (sorted/filtered/reordered) row & column order, so we resolve each back to its
 * stable `rows` index via the row's `id`, same as the focus tracking.
 */
export function useRangeClear({
  gridRef,
  rows,
  schema,
  writeCells,
}: UseRangeClearOptions) {
  return useCallback(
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
            const col =
              prop == null
                ? undefined
                : schema.columns.find((c) => c.key === String(prop));
            if (!col || (col.type !== "image" && col.type !== "tags")) continue;
            writes.push({ rowIndex, propKey: col.key, val: emptyValueFor(col) });
          }
        }
        writeCells(writes);
      })();
    },
    [gridRef, rows, schema, writeCells]
  );
}
