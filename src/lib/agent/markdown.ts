/**
 * The little bit of formatting a model's answer comes with: **bold**, *italic*, `code`, headings (# ...), bullet lists (- ...) and numbered lists (1. ...). It is read into a
 * plain structure that the page draws as elements, so nothing the model writes is ever put on the page as HTML, and anything that is not one of these stays as the text it is.
 */

export type Inline = { t: "text"; v: string } | { t: "b"; c: Inline[] } | { t: "i"; c: Inline[] } | { t: "code"; v: string };
export type Block = { t: "p"; c: Inline[] } | { t: "h"; c: Inline[] } | { t: "ul"; items: Inline[][] } | { t: "ol"; items: Inline[][] };

// Bold with ** or __, code with `, italic with * (not touching a space inside) or _ (only at the edge of a word, so snake_case stays as it is).
const INLINE = /\*\*([^*\n]+?)\*\*|__([^_\n]+?)__|`([^`\n]+?)`|\*([^\s*][^*\n]*?)\*|(?<![\w])_([^\s_][^_\n]*?)_(?![\w])/g;

export function parseInline(s: string): Inline[] {
  const out: Inline[] = [];
  let last = 0;
  for (const m of s.matchAll(INLINE)) {
    const at = m.index ?? 0;
    if (at > last) out.push({ t: "text", v: s.slice(last, at) });
    if (m[1] !== undefined || m[2] !== undefined) out.push({ t: "b", c: parseInline((m[1] ?? m[2])!) });
    else if (m[3] !== undefined) out.push({ t: "code", v: m[3] });
    else out.push({ t: "i", c: parseInline((m[4] ?? m[5])!) });
    last = at + m[0].length;
  }
  if (last < s.length) out.push({ t: "text", v: s.slice(last) });
  return out;
}

const BULLET = /^\s*[-*•]\s+(.*)$/;
const NUMBER = /^\s*\d+[.)]\s+(.*)$/;
const HEADING = /^\s*#{1,4}\s+(.*)$/;

/** The answer as blocks. A blank line ends a block; a line break inside a paragraph is kept. */
export function parseMarkdown(text: string): Block[] {
  const blocks: Block[] = [];
  let para: string[] = [];
  const flush = () => {
    if (para.length > 0) blocks.push({ t: "p", c: parseInline(para.join("\n")) });
    para = [];
  };
  const list = (kind: "ul" | "ol", item: string) => {
    flush();
    const last = blocks[blocks.length - 1];
    if (last && last.t === kind && !pendingBreak) last.items.push(parseInline(item));
    else blocks.push({ t: kind, items: [parseInline(item)] });
    pendingBreak = false;
  };
  let pendingBreak = false;
  for (const line of text.replace(/\r\n?/g, "\n").trim().split("\n")) {
    if (line.trim() === "") {
      flush();
      pendingBreak = true;
      continue;
    }
    const h = HEADING.exec(line);
    const b = BULLET.exec(line);
    const n = NUMBER.exec(line);
    if (h) {
      flush();
      blocks.push({ t: "h", c: parseInline(h[1]) });
      pendingBreak = false;
    } else if (b) list("ul", b[1]);
    else if (n) list("ol", n[1]);
    else {
      para.push(line);
      pendingBreak = false;
    }
  }
  flush();
  return blocks;
}

/** How many characters of text an answer has, not counting its markup (what a typing effect counts). */
export function blocksLength(blocks: Block[]): number {
  const inline = (nodes: Inline[]): number => nodes.reduce((sum, n) => sum + (n.t === "text" || n.t === "code" ? n.v.length : inline(n.c)), 0);
  return blocks.reduce((sum, b) => sum + (b.t === "ul" || b.t === "ol" ? b.items.reduce((s, item) => s + inline(item), 0) : inline(b.c)), 0);
}

/** The first `n` characters of an answer, still in its formatting: a bold phrase that is half typed is half of a bold phrase, so no stray ** shows while it is typed. */
export function truncateBlocks(blocks: Block[], n: number): Block[] {
  let rest = Math.max(0, n);
  const inline = (nodes: Inline[]): Inline[] => {
    const out: Inline[] = [];
    for (const node of nodes) {
      if (rest <= 0) break;
      if (node.t === "text" || node.t === "code") {
        const v = node.v.slice(0, rest);
        rest -= v.length;
        out.push({ ...node, v });
      } else out.push({ t: node.t, c: inline(node.c) });
    }
    return out;
  };
  const out: Block[] = [];
  for (const b of blocks) {
    if (rest <= 0) break;
    if (b.t === "ul" || b.t === "ol") {
      const items: Inline[][] = [];
      for (const item of b.items) {
        if (rest <= 0) break;
        items.push(inline(item));
      }
      out.push({ t: b.t, items });
    } else out.push({ t: b.t, c: inline(b.c) });
  }
  return out;
}

/** An answer as plain text, for quoting a part of it: its formatting dropped, its lines and items joined with single spaces. */
export function plainText(blocks: Block[]): string {
  const inline = (nodes: Inline[]): string => nodes.map((n) => (n.t === "text" || n.t === "code" ? n.v : inline(n.c))).join("");
  return blocks
    .map((b) => (b.t === "ul" || b.t === "ol" ? b.items.map(inline).join("; ") : inline(b.c)))
    .join(" ")
    .replace(/\s+/g, " ")
    .trim();
}

/** An answer as text to paste somewhere: its formatting dropped but its lines kept, lists as "- " and "1. " lines, blocks apart by a blank line. */
export function plainDocument(blocks: Block[]): string {
  const inline = (nodes: Inline[]): string => nodes.map((n) => (n.t === "text" || n.t === "code" ? n.v : inline(n.c))).join("");
  return blocks
    .map((b) => (b.t === "ul" ? b.items.map((item) => `- ${inline(item)}`).join("\n") : b.t === "ol" ? b.items.map((item, i) => `${i + 1}. ${inline(item)}`).join("\n") : inline(b.c)))
    .join("\n\n");
}
