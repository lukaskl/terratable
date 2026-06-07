import { parse } from "jsonc-parser";
import type { TableSchema, Row } from "./types.js";

export function parseSchema(raw: string): TableSchema {
  return parse(raw) as TableSchema;
}

export function parseData(raw: string): Row[] {
  return parse(raw) as Row[];
}
