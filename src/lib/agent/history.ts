import type { ChatMessage } from "./chat.ts";

/** What one request may carry: the last few turns, each cut short. The page keeps the whole conversation; the model only needs the recent part. */
export const MAX_TURNS = 12;
export const MAX_CHARS = 2000;

/** Cleans what the page sent into turns the model accepts: text only, alternating, starting and ending with the person. Returns null when there is nothing to answer. */
export function cleanHistory(raw: unknown): ChatMessage[] | null {
  if (!Array.isArray(raw)) return null;
  const turns: ChatMessage[] = [];
  for (const m of raw.slice(-MAX_TURNS)) {
    const r = m as { role?: unknown; content?: unknown };
    if ((r?.role !== "user" && r?.role !== "assistant") || typeof r.content !== "string" || !r.content.trim()) continue;
    const content = r.content.trim().slice(0, MAX_CHARS);
    const last = turns[turns.length - 1];
    if (last && last.role === r.role) last.content = `${last.content}\n${content}`.slice(0, MAX_CHARS);
    else turns.push({ role: r.role, content });
  }
  while (turns.length && turns[0].role !== "user") turns.shift();
  return turns.length && turns[turns.length - 1].role === "user" ? turns : null;
}
