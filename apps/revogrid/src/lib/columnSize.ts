import type { SchemaColumn } from "../types.js";

/** Default pixel width for a column, keyed off its semantic type. */
export function columnSize(col: SchemaColumn): number {
  switch (col.type) {
    case "image":
      return 80;
    case "rating":
      return 120;
    case "number":
      return 100;
    case "enum":
      return 130;
    case "tags":
      return 230;
    case "url":
      return 250;
    case "markdown":
      return 300;
    default:
      return 160;
  }
}
