import { useCallback } from "react";
import type React from "react";
import type { RevoGridCustomEvent } from "@revolist/react-datagrid";
import type { Row } from "../types.js";

interface UseRowReorderOptions {
  gridRef: React.RefObject<HTMLRevoGridElement | null>;
  rows: Row[];
  moveRow: (fromIndex: number, toIndex: number) => void;
}

/**
 * Row drag-to-reorder (F02). RevoGrid's `roworderchanged` fires with the
 * *visual* `from`/`to` indices before it reorders its own internal store —
 * we always cancel that internal reorder and drive the move ourselves so the
 * grid stays a thin view over `rows` (same "controlled `source`" approach as
 * every other mutation here).
 *
 * `from`/`to` only line up with `rows` indices when the visual order matches
 * the source order, i.e. no sort or filter is narrowing/reordering the view —
 * otherwise there's no sensible source position to write the drop to, so the
 * drag is rejected.
 */
export function useRowReorder({ gridRef, rows, moveRow }: UseRowReorderOptions) {
  return useCallback(
    (e: RevoGridCustomEvent<{ from: number; to: number }>) => {
      e.preventDefault();
      const { from, to } = e.detail;
      if (from === to) return;

      const grid = gridRef.current;
      if (!grid) return;

      void (async () => {
        const visibleRows = (await grid.getVisibleSource("rgRow")) as Row[];
        const noSortOrFilter =
          visibleRows.length === rows.length &&
          visibleRows.every((row, i) => row.id === rows[i]?.id);
        if (!noSortOrFilter) return;

        moveRow(from, to);
      })();
    },
    [gridRef, rows, moveRow]
  );
}
