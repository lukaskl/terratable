import { parseTree, createScanner, type Node } from "jsonc-parser";

// jsonc-parser exports SyntaxKind as an ambient const enum, which tsc with
// isolatedModules forbids referencing. Use numeric literals instead (values
// are stable across jsonc-parser v3.x; verified against the UMD build).
const SK_LINE_COMMENT = 12; // SyntaxKind.LineCommentTrivia
const SK_BLOCK_COMMENT = 13; // SyntaxKind.BlockCommentTrivia
const SK_EOF = 17; // SyntaxKind.EOF

/** Offset of the start of the line containing `off`. */
function lineStartOffset(text: string, off: number): number {
  let i = off;
  while (i > 0 && text[i - 1] !== "\n") i--;
  return i;
}

/** True if everything between the line start and `off` is whitespace. */
function isOwnLine(text: string, off: number): boolean {
  return /^[ \t]*$/.test(text.slice(lineStartOffset(text, off), off));
}

interface CommentSpan {
  start: number;
  end: number;
  ownLine: boolean;
}

/** All comment token spans in `text`, flagged own-line vs trailing. */
function collectComments(text: string): CommentSpan[] {
  const scanner = createScanner(text, false);
  const spans: CommentSpan[] = [];
  let kind = scanner.scan();
  while ((kind as number) !== SK_EOF) {
    const isComment =
      (kind as number) === SK_LINE_COMMENT ||
      (kind as number) === SK_BLOCK_COMMENT;
    if (isComment) {
      const start = scanner.getTokenOffset();
      spans.push({
        start,
        end: start + scanner.getTokenLength(),
        ownLine: isOwnLine(text, start),
      });
    }
    kind = scanner.scan();
  }
  return spans;
}

function findArrayNode(
  root: Node | undefined,
  path: (string | number)[]
): Node {
  let node = root;
  for (const seg of path) {
    const prop = node?.children?.find(
      (c) => c.type === "property" && c.children?.[0].value === seg
    );
    node = prop?.children?.[1];
  }
  if (!node || node.type !== "array") {
    throw new Error(`reorderJsonc: no array at path [${path.join(", ")}]`);
  }
  return node;
}

/**
 * Walk upward from an element to absorb a contiguous run of own-line comments
 * directly above it (only whitespace between them). Returns the line-start
 * offset of the topmost absorbed comment, or the element's own line start.
 */
function blockStart(
  text: string,
  elementOffset: number,
  comments: CommentSpan[]
): number {
  let top = lineStartOffset(text, elementOffset);
  for (;;) {
    const above = comments.find(
      (c) =>
        c.ownLine &&
        c.end <= top &&
        /^[ \t\r\n]*$/.test(text.slice(c.end, top))
    );
    if (!above) return top;
    top = lineStartOffset(text, above.start);
  }
}

/**
 * Reorder a JSONC array's elements while preserving each element's exact
 * source formatting and the comments that belong to it:
 *   - comments INSIDE an element travel automatically (within its span)
 *   - own-line comments directly ABOVE an element travel with it
 *
 * LIMITATION (accepted): a trailing same-line comment (`{...}, // note`) is
 * NOT relocated — it stays attached to its slot position. This does not
 * corrupt output; the comment simply remains where it was.
 *
 * @param text     raw JSONC source
 * @param path     path to the array ([] for a top-level array, ["columns"], …)
 * @param newOrder permutation: newOrder[i] = original index now at position i
 */
export function reorderArrayElements(
  text: string,
  path: (string | number)[],
  newOrder: number[]
): string {
  const arr = findArrayNode(parseTree(text), path);
  const els = arr.children ?? [];
  if (els.length < 2) return text;

  const comments = collectComments(text);
  const blocks = els.map((el) => {
    const start = blockStart(text, el.offset, comments);
    const end = el.offset + el.length;
    return { start, end, text: text.slice(start, end) };
  });

  let out = text.slice(0, blocks[0].start);
  for (let i = 0; i < blocks.length; i++) {
    out += blocks[newOrder[i]].text;
    if (i < blocks.length - 1) {
      // Fixed separator slot (comma + whitespace/newlines) — never moves.
      out += text.slice(blocks[i].end, blocks[i + 1].start);
    }
  }
  out += text.slice(blocks[blocks.length - 1].end);
  return out;
}

/**
 * Build the permutation array for moving one element from `from` to `to`
 * (splice semantics: remove at `from`, insert at `to`).
 *
 * @param n    array length
 * @param from source index
 * @param to   destination index
 */
export function moveIndex(n: number, from: number, to: number): number[] {
  const order = Array.from({ length: n }, (_, i) => i);
  const [item] = order.splice(from, 1);
  order.splice(to, 0, item);
  return order;
}
