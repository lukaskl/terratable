import { useCallback, useState } from "react";
import type {
  ColumnRegular,
  FocusAfterRenderEvent,
  RevoGridCustomEvent,
} from "@revolist/react-datagrid";
import type { Row } from "../types.js";

export type FocusedCell = { rowId: unknown; column: ColumnRegular };

/** Tracks the currently focused cell (for the row-delete button and clears). */
export function useFocusedCell() {
  const [focusedCell, setFocusedCell] = useState<FocusedCell | null>(null);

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

  return { focusedCell, setFocusedCell, handleAfterFocus };
}
