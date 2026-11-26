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
