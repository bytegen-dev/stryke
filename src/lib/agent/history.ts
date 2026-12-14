import type { ChatMessage } from "./chat.ts";

/** What one request may carry: the last few turns, each cut short. The page keeps the whole conversation; the model only needs the recent part. */
export const MAX_TURNS = 12;
export const MAX_CHARS = 2000;
/** The most of an earlier message that is carried along when the person replies to it. */
export const MAX_QUOTE = 300;

/** A turn without the quotes of earlier messages: what the person wrote themselves. */
export const unquoted = (text: string) => text.replace(/^\(Replying to (?:your earlier answer|my earlier message): ".*"\)$\n?/gm, "");

/** The line that says which earlier message a turn replies to, or nothing when it replies to none (or what was sent is not a quote). */
function quoteOf(raw: unknown): string {
  const q = raw as { from?: unknown; text?: unknown } | null;
  if (!q || typeof q.text !== "string" || (q.from !== "user" && q.from !== "assistant")) return "";
  const text = q.text.replace(/\s+/g, " ").trim().slice(0, MAX_QUOTE);
  return text ? `(Replying to ${q.from === "assistant" ? "your earlier answer" : "my earlier message"}: "${text}")\n` : "";
}

/** The message the person has just sent, as it is saved: the last one in what the page sent, cut to length, with the short quote when it replies to an earlier one. Null when there is none. */
export function lastUserTurn(raw: unknown): { content: string; replyTo?: { from: "user" | "assistant"; text: string } } | null {
  if (!Array.isArray(raw)) return null;
  const r = raw[raw.length - 1] as { role?: unknown; content?: unknown; replyTo?: unknown } | undefined;
  if (r?.role !== "user" || typeof r.content !== "string" || !r.content.trim()) return null;
  const q = r.replyTo as { from?: unknown; text?: unknown } | null | undefined;
  const text = q && typeof q.text === "string" ? q.text.replace(/\s+/g, " ").trim().slice(0, MAX_QUOTE) : "";
  const from: "user" | "assistant" | null = q?.from === "user" ? "user" : q?.from === "assistant" ? "assistant" : null;
  const replyTo = text && from ? { from, text } : undefined;
  return { content: r.content.trim().slice(0, MAX_CHARS), ...(replyTo ? { replyTo } : {}) };
}

/** Cleans what the page sent into turns the model accepts: text only, alternating, starting and ending with the person. Returns null when there is nothing to answer. */
export function cleanHistory(raw: unknown): ChatMessage[] | null {
  if (!Array.isArray(raw)) return null;
  const turns: ChatMessage[] = [];
  for (const m of raw.slice(-MAX_TURNS)) {
    const r = m as { role?: unknown; content?: unknown; replyTo?: unknown };
    if ((r?.role !== "user" && r?.role !== "assistant") || typeof r.content !== "string" || !r.content.trim()) continue;
    // A reply to one earlier message carries a short quote of it, in words the model reads as context, so it knows which message the person means.
    const quote = r.role === "user" ? quoteOf(r.replyTo) : "";
    const content = `${quote}${r.content.trim()}`.slice(0, MAX_CHARS);
    const last = turns[turns.length - 1];
    if (last && last.role === r.role) last.content = `${last.content}\n${content}`.slice(0, MAX_CHARS);
    else turns.push({ role: r.role, content });
  }
  while (turns.length && turns[0].role !== "user") turns.shift();
  return turns.length && turns[turns.length - 1].role === "user" ? turns : null;
}
