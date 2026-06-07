import type { ColumnRegular } from "@revolist/react-datagrid";
import { marked } from "marked";
import { resolveImageUrl } from "@workspace/file-sync/client";
import { columnSize } from "../lib/columnSize.js";
import type { SchemaColumn } from "../types.js";
import { emptyCell } from "./cellPrimitives.js";
import { ENUM_CHIP_CLASS, ENUM_CHIP_FALLBACK } from "./enumColors.js";

// RevoGrid cell templates use Stencil's hyperscript h(), NOT React.createElement.
// This means rich HTML — images, chips, rendered markdown — renders natively
// inside every cell without an overlay or editor, unlike Glide's canvas approach.
// Cells live in the light DOM, so Tailwind utility classes style them directly.

export function buildColumn(col: SchemaColumn): ColumnRegular {
  const base: ColumnRegular = {
    prop: col.key,
    name: col.label,
    size: columnSize(col),
    sortable: true,
    filter: "rgString",
  };

  switch (col.type) {
    // ── image ──────────────────────────────────────────────────────────────
    case "image":
      return {
        ...base,
        readonly: true,
        filter: false,
        cellTemplate(h, { model, prop }) {
          const src = resolveImageUrl(String(model[prop as string] ?? ""));
          if (!src) return emptyCell(h);
          return h("img", {
            src,
            alt: "",
            class: "block h-[38px] w-[38px] rounded object-cover",
          });
        },
      };

    // ── tags ───────────────────────────────────────────────────────────────
    case "tags":
      return {
        ...base,
        // No built-in array editor in RevoGrid — read-only display; noted as a gap
        readonly: true,
        cellTemplate(h, { model, prop }) {
          const tags = Array.isArray(model[prop as string])
            ? (model[prop as string] as string[])
            : [];
          if (tags.length === 0) return emptyCell(h);
          return h(
            "div",
            { class: "flex flex-wrap items-center gap-1 py-0.5" },
            // Pass as array (h overload: h(sel, data, Array<VNode>))
            tags.map((tag) =>
              h(
                "span",
                {
                  class:
                    "whitespace-nowrap rounded-full bg-indigo-100 px-2 py-px text-[11px] font-medium text-indigo-800",
                },
                tag
              )
            )
          );
        },
      };

    // ── enum ───────────────────────────────────────────────────────────────
    case "enum":
      return {
        ...base,
        cellTemplate(h, { model, prop }) {
          const val = String(model[prop as string] ?? "");
          if (!val) return emptyCell(h);
          const chip = ENUM_CHIP_CLASS[val] ?? ENUM_CHIP_FALLBACK;
          return h(
            "span",
            {
              class: `rounded-full px-2.5 py-0.5 text-[11px] font-semibold capitalize ${chip}`,
            },
            val
          );
        },
      };

    // ── rating ─────────────────────────────────────────────────────────────
    case "rating":
      return {
        ...base,
        filter: false,
        cellTemplate(h, { model, prop }) {
          const raw = model[prop as string];
          const val = typeof raw === "number" ? raw : Number(raw) || 0;
          const max = col.max ?? 5;
          const filled = Math.min(Math.max(val, 0), max);
          return h(
            "span",
            { class: "text-[15px] tracking-[1px] text-amber-500" },
            "★".repeat(filled) + "☆".repeat(max - filled)
          );
        },
      };

    // ── markdown ───────────────────────────────────────────────────────────
    // RevoGrid renders real HTML in the cell — unlike Glide which strips to
    // plain text. The `cell-markdown` class styles the injected child nodes
    // (p/strong/em/code) that Tailwind utilities can't reach via innerHTML.
    case "markdown":
      return {
        ...base,
        cellTemplate(h, { model, prop }) {
          const raw = String(model[prop as string] ?? "");
          // marked.parse is synchronous by default in marked v9+
          const html = marked.parse(raw) as string;
          return h("div", {
            class: "cell-markdown max-h-[42px] overflow-hidden text-xs leading-normal",
            innerHTML: html,
          });
        },
      };

    // ── url ────────────────────────────────────────────────────────────────
    case "url":
      return {
        ...base,
        cellTemplate(h, { model, prop }) {
          const url = String(model[prop as string] ?? "");
          if (!url) return emptyCell(h);
          return h(
            "a",
            {
              href: url,
              target: "_blank",
              rel: "noopener noreferrer",
              class:
                "block overflow-hidden text-ellipsis whitespace-nowrap text-xs text-indigo-500 underline",
              onClick: (e: Event) => e.stopPropagation(),
            },
            url
          );
        },
      };

    // ── number ─────────────────────────────────────────────────────────────
    case "number":
      return {
        ...base,
        filter: "rgNumber",
        cellTemplate(h, { model, prop }) {
          const val = model[prop as string];
          if (val == null) return emptyCell(h);
          const display = String(val) + (col.unit ? ` ${col.unit}` : "");
          return h("span", { class: "block pr-2 text-right" }, display);
        },
      };

    // ── text (default) ─────────────────────────────────────────────────────
    default:
      return base;
  }
}
