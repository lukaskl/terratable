import type { Row, SchemaColumn } from "../types.js";
import { emptyValueFor } from "./coerce.js";

/** Next zero-padded numeric id, one greater than the current max. */
export function nextRowId(rows: Row[]): string {
  let max = 0;
  for (const row of rows) {
    const num = Number(row.id);
    if (Number.isFinite(num) && num > max) max = num;
  }
  return String(max + 1).padStart(4, "0");
}

/** A blank row with every column seeded to its empty value. */
export function buildBlankRow(columns: SchemaColumn[], id: string): Row {
  const row: Row = { id };
  for (const col of columns) {
    row[col.key] = emptyValueFor(col);
  }
  return row;
}
