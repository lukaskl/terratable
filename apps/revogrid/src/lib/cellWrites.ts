import type {
  AfterEditEvent,
  BeforeSaveDataDetails,
} from "@revolist/react-datagrid";
import { coerceValue } from "./coerce.js";
import type { Row, TableSchema } from "../types.js";

// A single cell write, as a (row, prop, value) triple ready for a surgical edit.
export type CellWrite = { rowIndex: number; propKey: string; val: unknown };

// Narrow AfterEditEvent union to a single-cell edit.
export function isSingleCellEdit(e: AfterEditEvent): e is BeforeSaveDataDetails {
  return "prop" in e && "rowIndex" in e;
}

// Turn an `afteredit` detail into the list of cell writes it implies, coercing
// each value by its column type so numbers/ratings land as JSON numbers.
//
// Single-cell edits map straight to one write. Range edits (fill/paste/clear)
// give `data` (row index → changed props) plus `models` (the underlying row
// objects); resolving each model to its position in `rows` via `model.id` means
// sort/filter order never has to match the raw `data.jsonc` row order.
export function collectWrites(
  detail: AfterEditEvent,
  schema: TableSchema,
  rows: Row[]
): CellWrite[] {
  const colFor = (key: string) => schema.columns.find((c) => c.key === key);

  if (isSingleCellEdit(detail)) {
    const propKey = String(detail.prop);
    const col = colFor(propKey);
    return [
      {
        rowIndex: detail.rowIndex,
        propKey,
        val: col ? coerceValue(col, detail.val) : detail.val,
      },
    ];
  }

  const writes: CellWrite[] = [];
  for (const [key, changedProps] of Object.entries(detail.data)) {
    const model = detail.models[Number(key)] as Row | undefined;
    if (!model) continue;
    const rowIndex = rows.findIndex((row) => row.id === model.id);
    if (rowIndex === -1) continue;

    for (const [propKey, val] of Object.entries(changedProps)) {
      const col = colFor(propKey);
      writes.push({ rowIndex, propKey, val: col ? coerceValue(col, val) : val });
    }
  }
  return writes;
}
