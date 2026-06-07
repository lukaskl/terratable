import { useCallback, useEffect, useRef, useState } from "react";
import { RevoGrid } from "@revolist/react-datagrid";
import type {
  AfterEditEvent,
  RevoGridCustomEvent,
} from "@revolist/react-datagrid";
import { parseSchema } from "./parseTable.js";
import { collectWrites } from "./lib/cellWrites.js";
import { useTableData } from "./hooks/useTableData.js";
import { useFocusedCell } from "./hooks/useFocusedCell.js";
import { useRangeClear } from "./hooks/useRangeClear.js";
import { useRowReorder } from "./hooks/useRowReorder.js";
import { Toolbar } from "./components/Toolbar.js";
import type { TableSchema } from "./types.js";

interface Props {
  initialSchemaRaw: string;
  initialDataRaw: string;
  /** Relative path to data.jsonc (e.g. "data.jsonc"), used on the WS wire. */
  dataRelPath: string;
  /** Relative path to schema.jsonc, used when persisting column reorder. */
  schemaRelPath: string;
}

export default function RevoTable({
  initialSchemaRaw,
  dataRelPath,
  schemaRelPath,
}: Props) {
  const [schema] = useState<TableSchema>(() => parseSchema(initialSchemaRaw));

  // Underlying web component instance — needed to read the live multi-cell
  // selection (`getSelectedRange`/`getVisibleSource`/`getColumns`) for range
  // operations RevoGrid doesn't expose through the `afteredit` event (F07).
  const gridRef = useRef<HTMLRevoGridElement | null>(null);

  const { rows, columns, writeCells, addRow, deleteRow, moveRow, reorderColumns } =
    useTableData(schema, dataRelPath, schemaRelPath, initialSchemaRaw);
  const { focusedCell, setFocusedCell, handleAfterFocus } = useFocusedCell();
  const handleKeyDown = useRangeClear({ gridRef, rows, schema, writeCells });
  const handleRoworderchanged = useRowReorder({ gridRef, rows, moveRow });

  const handleAfteredit = useCallback(
    (e: RevoGridCustomEvent<AfterEditEvent>) => {
      writeCells(collectWrites(e.detail, schema, rows));
    },
    [schema, rows, writeCells]
  );

  const handleDeleteRow = useCallback(() => {
    if (!focusedCell) return;
    deleteRow(focusedCell.rowId);
    setFocusedCell(null);
  }, [focusedCell, deleteRow, setFocusedCell]);

  // Column drag-to-reorder: `columndragend` is emitted by the ColumnMovePlugin
  // via dispatchEvent (not a Stencil EventEmitter), so it doesn't appear in the
  // React component's JSX props. Wire it directly on the DOM element.
  // `reorderColumns` is stable (useCallback + [schemaRelPath]), so the effect
  // only re-runs if schemaRelPath changes (never at runtime).
  useEffect(() => {
    const grid = gridRef.current;
    if (!grid) return;
    const handler = (e: Event) => {
      const { order, type } = (e as CustomEvent<{ order: number[]; type: string }>).detail;
      // Only persist regular (non-pinned) column reorders.
      if (type !== "rgCol") return;
      reorderColumns(order);
    };
    grid.addEventListener("columndragend", handler);
    return () => grid.removeEventListener("columndragend", handler);
  }, [reorderColumns]);

  return (
    <div
      className="flex-1 flex flex-col overflow-hidden"
      style={{ minHeight: 0 }}
      onKeyDown={handleKeyDown}
    >
      <Toolbar
        onAddRow={addRow}
        onDeleteRow={handleDeleteRow}
        canDelete={!!focusedCell}
      />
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
          onRoworderchanged={handleRoworderchanged}
          style={{ height: "100%", width: "100%" }}
        />
      </div>
    </div>
  );
}
