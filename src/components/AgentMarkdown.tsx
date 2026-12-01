import { Fragment } from "react";
import { parseMarkdown, type Block, type Inline } from "@/lib/agent/markdown.ts";

function inline(nodes: Inline[]): React.ReactNode {
  return nodes.map((n, i) => {
    if (n.t === "text") return <Fragment key={i}>{n.v}</Fragment>;
    if (n.t === "b") return <strong key={i} className="font-bold text-foreground">{inline(n.c)}</strong>;
    if (n.t === "i") return <em key={i}>{inline(n.c)}</em>;
    return <code key={i} className="bg-background/60 px-1 text-[0.92em]">{n.v}</code>;
  });
}

function block(b: Block, i: number): React.ReactNode {
  if (b.t === "p") return <p key={i} className="whitespace-pre-wrap break-words">{inline(b.c)}</p>;
  if (b.t === "h") return <p key={i} className="break-words font-bold text-foreground">{inline(b.c)}</p>;
  const Tag = b.t === "ul" ? "ul" : "ol";
  return (
    <Tag key={i} className={b.t === "ul" ? "list-disc space-y-1 pl-6" : "list-decimal space-y-1 pl-8"}>
      {b.items.map((item, j) => (
        <li key={j} className="break-words">{inline(item)}</li>
      ))}
    </Tag>
  );
}

/** Blocks of an answer drawn as elements (never as HTML from the model). */
export function MarkdownBlocks({ blocks }: { blocks: Block[] }) {
  return <div className="flex flex-col gap-2">{blocks.map(block)}</div>;
}

/** A CoTrader's answer with its formatting drawn: bold, italic, code, headings and lists. */
export function AgentMarkdown({ text }: { text: string }) {
  return <MarkdownBlocks blocks={parseMarkdown(text)} />;
}
