export type ColumnType =
  | "text"
  | "image"
  | "number"
  | "enum"
  | "rating"
  | "tags"
  | "markdown"
  | "url";

export interface SchemaColumn {
  key: string;
  label: string;
  type: ColumnType;
  unit?: string;
  options?: string[];
  max?: number;
}

export interface TableSchema {
  title: string;
  columns: SchemaColumn[];
}

export type Row = Record<string, unknown>;
