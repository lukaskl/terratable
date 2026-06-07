import { describe, expect, it } from "vitest";
import { parse } from "jsonc-parser";
import { moveIndex, reorderArrayElements } from "./reorderJsonc.js";

// ── helpers ────────────────────────────────────────────────────────────────

/** Build permutation: move element at `from` to `to`. */
function perm(n: number, from: number, to: number) {
  return moveIndex(n, from, to);
}

// ── moveIndex ──────────────────────────────────────────────────────────────

describe("moveIndex", () => {
  it("moves forward", () => {
    expect(moveIndex(4, 0, 2)).toEqual([1, 2, 0, 3]);
  });

  it("moves backward", () => {
    expect(moveIndex(4, 3, 1)).toEqual([0, 3, 1, 2]);
  });

  it("no-op when from === to", () => {
    expect(moveIndex(3, 1, 1)).toEqual([0, 1, 2]);
  });
});

// ── case 1: inner comment travels with its element ─────────────────────────

describe("reorderArrayElements — case 1: inner comment", () => {
  const src = `[
  {
    "id": 1,
    // inner comment on row 1
    "name": "Alice"
  },
  {
    "id": 2,
    "name": "Bob"
  }
]`;

  it("moves the multi-line element with its inner comment down", () => {
    // Move element 0 to position 1 (swap)
    const result = reorderArrayElements(src, [], perm(2, 0, 1));
    // Inner comment must survive
    expect(result).toContain("// inner comment on row 1");
    // Output must be valid JSONC that parses to [Bob, Alice]
    const parsed = parse(result) as Array<{ id: number; name: string }>;
    expect(parsed[0].id).toBe(2);
    expect(parsed[1].id).toBe(1);
    expect(parsed[1].name).toBe("Alice");
  });

  it("round-trip: parsed values match reordered source array", () => {
    const original = parse(src) as Array<{ id: number }>;
    const result = reorderArrayElements(src, [], perm(2, 0, 1));
    const reordered = parse(result) as Array<{ id: number }>;
    expect(reordered[0].id).toBe(original[1].id);
    expect(reordered[1].id).toBe(original[0].id);
  });
});

// ── case 2: leading own-line comment travels with its element ──────────────

describe("reorderArrayElements — case 2: leading own-line comment", () => {
  const src = `[
  // row A
  { "id": 1, "name": "Alice" },
  // row B
  { "id": 2, "name": "Bob" },
  // row C
  { "id": 3, "name": "Carol" }
]`;

  it("moves middle element (and its comment) to the top", () => {
    // Move element 1 (Bob) to position 0
    const result = reorderArrayElements(src, [], perm(3, 1, 0));
    const parsed = parse(result) as Array<{ id: number }>;
    expect(parsed[0].id).toBe(2); // Bob is first
    expect(parsed[1].id).toBe(1); // Alice second
    expect(parsed[2].id).toBe(3); // Carol last
  });

  it("each comment moves with its row", () => {
    const result = reorderArrayElements(src, [], perm(3, 1, 0));
    // The lines should appear in the right association:
    const bobIdx = result.indexOf("// row B");
    const bobObjIdx = result.indexOf('"id": 2');
    const aliceIdx = result.indexOf("// row A");
    const aliceObjIdx = result.indexOf('"id": 1');
    // Each comment must come before its own object
    expect(bobIdx).toBeLessThan(bobObjIdx);
    expect(aliceIdx).toBeLessThan(aliceObjIdx);
    // Bob's comment must come before Alice's comment
    expect(bobIdx).toBeLessThan(aliceIdx);
  });

  it("round-trip parse", () => {
    const original = parse(src) as Array<{ id: number }>;
    const result = reorderArrayElements(src, [], perm(3, 1, 0));
    const reordered = parse(result) as Array<{ id: number }>;
    const expected = [original[1], original[0], original[2]].map((r) => r.id);
    expect(reordered.map((r) => r.id)).toEqual(expected);
  });
});

// ── case 3: trailing same-line comment — no corruption ─────────────────────

describe("reorderArrayElements — case 3: trailing same-line comment", () => {
  const src = `[
  { "id": 1 }, // first
  { "id": 2 }  // second
]`;

  it("output is still valid JSONC after swap", () => {
    const result = reorderArrayElements(src, [], perm(2, 0, 1));
    expect(() => parse(result)).not.toThrow();
    const parsed = parse(result) as Array<{ id: number }>;
    expect(parsed[0].id).toBe(2);
    expect(parsed[1].id).toBe(1);
  });
});

// ── case 4: no-op / single element ────────────────────────────────────────

describe("reorderArrayElements — case 4: no-op / single element", () => {
  it("returns input unchanged for a single-element array", () => {
    const src = `[{ "id": 1 }]`;
    expect(reorderArrayElements(src, [], [0])).toBe(src);
  });

  it("returns input unchanged for an empty array", () => {
    const src = `[]`;
    expect(reorderArrayElements(src, [], [])).toBe(src);
  });
});

// ── case 5: nested path — ["columns"] ─────────────────────────────────────

describe("reorderArrayElements — case 5: nested path", () => {
  const src = `{
  // file-level comment
  "title": "Coffee Machines",
  "columns": [
    { "key": "name", "label": "Name", "type": "text" },
    { "key": "price", "label": "Price", "type": "number" },
    { "key": "type", "label": "Type", "type": "enum" }
  ]
}`;

  it("reorders columns without touching the rest of the file", () => {
    // Swap first two columns
    const result = reorderArrayElements(src, ["columns"], perm(3, 0, 1));
    const parsed = parse(result) as {
      title: string;
      columns: Array<{ key: string }>;
    };
    expect(parsed.title).toBe("Coffee Machines");
    expect(parsed.columns[0].key).toBe("price");
    expect(parsed.columns[1].key).toBe("name");
    expect(parsed.columns[2].key).toBe("type");
  });

  it("preserves file-level comment byte-for-byte", () => {
    const result = reorderArrayElements(src, ["columns"], perm(3, 0, 1));
    expect(result).toContain("// file-level comment");
    // Title line unchanged
    expect(result).toContain('"title": "Coffee Machines"');
  });

  it("round-trip parse for nested reorder", () => {
    const original = parse(src) as { columns: Array<{ key: string }> };
    const result = reorderArrayElements(src, ["columns"], perm(3, 0, 1));
    const reordered = parse(result) as { columns: Array<{ key: string }> };
    const expectedKeys = [
      original.columns[1].key,
      original.columns[0].key,
      original.columns[2].key,
    ];
    expect(reordered.columns.map((c) => c.key)).toEqual(expectedKeys);
  });
});
