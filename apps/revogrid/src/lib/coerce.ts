import type { SchemaColumn } from "../types.js";

// Coerce an edited value to the JSON type its column expects, so numbers and
// ratings land in data.jsonc as JSON numbers (not strings) and similar for
// any other non-text type the editor hands back as a string.
export function coerceValue(col: SchemaColumn, raw: unknown): unknown {
  switch (col.type) {
    case "number":
    case "rating": {
      if (raw === "" || raw === null || raw === undefined) return null;
      const num = typeof raw === "number" ? raw : Number(raw);
      return Number.isFinite(num) ? num : null;
    }
    default:
      return raw;
  }
}

// Empty value for a column type, used both to clear a cell (F07) and to seed
// a freshly appended row (F13).
export function emptyValueFor(col: SchemaColumn): unknown {
  switch (col.type) {
    case "number":
    case "rating":
    case "image":
      return null;
    case "tags":
      return [];
    default:
      return "";
  }
}
