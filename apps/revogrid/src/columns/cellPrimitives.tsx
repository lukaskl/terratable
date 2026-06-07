import type { ColumnRegular } from "@revolist/react-datagrid";

// RevoGrid cell templates use Stencil's hyperscript h(), NOT React.createElement.
// `H` is that hyperscript factory, recovered from ColumnRegular so we don't have
// to depend on RevoGrid's internal type names.
type CellTemplate = NonNullable<ColumnRegular["cellTemplate"]>;
export type H = Parameters<CellTemplate>[0];

// Cells render in the light DOM, so Tailwind utility classes apply to them just
// like the rest of the app. Reused class strings live here as named constants so
// the JIT compiler can see the literals and there's a single source of truth.

/** Muted em-dash placeholder shown for empty cells. */
export const PLACEHOLDER_CLASS = "text-gray-400";

export function emptyCell(h: H) {
  return h("span", { class: PLACEHOLDER_CLASS }, "—");
}
