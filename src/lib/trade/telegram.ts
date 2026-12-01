import { isSolanaAddress } from "../base58.ts";

/**
 * Calls out of a Telegram chat. Telegram Desktop can export a chat as JSON ("Export chat history", format JSON); this reads that file and finds each Solana coin
 * the chat mentioned, who mentioned it first, and when. That first mention is the call: later mentions (people repeating it, bots echoing the address) are not
 * new calls, so a coin is counted once, for the person who brought it.
 *
 * It runs in the visitor's browser: the chat text never leaves their device. Only the coin addresses and the times of the calls go on to be priced; the names of the callers stay in the browser.
 */

export interface Call {
  /** The coin's address. */
  mint: string;
  /** When it was first mentioned, in seconds since 1970. */
  time: number;
  /** Who mentioned it first, as the export names them. */
  caller: string;
  /** Which chat it was in (an export can hold several). */
  chat: string;
}

export interface ParsedChat {
  calls: Call[];
  /** Messages read (service messages such as "joined the group" are not counted). */
  messages: number;
  /** How many different people made a call. */
  callers: number;
  /** The chat's name, or the first one's when the export holds several. */
  name: string;
}

/** Never a call: SOL (wrapped), USDC and USDT, which people post as the thing they trade against, and the system program (an address of all ones). */
const NOT_A_CALL = new Set(["11111111111111111111111111111111", "So11111111111111111111111111111111111111112", "EPjFWdd5AufqSSqeM2qN1xzybapC8G4wEGGkZwyTDt1v", "Es9vMFrzaCERmJfrF4H2FYD4KCoNkY11McCe8BenwNYB"]);

/** A base58 run of 32 to 44 characters not touching more base58 (so a transaction signature, which is longer, is not cut into addresses). */
const CANDIDATE = /(?<![1-9A-HJ-NP-Za-km-z])[1-9A-HJ-NP-Za-km-z]{32,44}(?![1-9A-HJ-NP-Za-km-z])/g;

/** The coin addresses in a piece of text, in the order they appear, each once. */
export function mintsIn(text: string): string[] {
  const found: string[] = [];
  for (const m of text.matchAll(CANDIDATE)) {
    const s = m[0];
    if (!found.includes(s) && !NOT_A_CALL.has(s) && isSolanaAddress(s)) found.push(s);
  }
  return found;
}

/** A message's text: Telegram gives a plain string, or a list of pieces (plain strings and formatted ones such as links, each with its own `text`). */
function textOf(m: Record<string, unknown>): string {
  const t = m.text;
  let out = "";
  if (typeof t === "string") out = t;
  else if (Array.isArray(t)) out = t.map((p) => (typeof p === "string" ? p : typeof (p as { text?: unknown })?.text === "string" ? (p as { text: string }).text : "")).join("");
  // A link whose shown words are something else keeps its address in `href`; the entities list has it.
  const entities = m.text_entities;
  if (Array.isArray(entities)) {
    for (const e of entities) {
      const x = e as { text?: unknown; href?: unknown };
      if (typeof x?.href === "string") out += ` ${x.href}`;
    }
  }
  return out;
}

function timeOf(m: Record<string, unknown>): number | null {
  const unix = Number(m.date_unixtime);
  if (Number.isFinite(unix) && unix > 0) return unix;
  if (typeof m.date === "string") {
    const ms = Date.parse(m.date);
    if (Number.isFinite(ms)) return Math.floor(ms / 1000);
  }
  return null;
}

/** Reads a Telegram Desktop JSON export (one chat, or a full export holding several) and returns its calls, oldest first. Throws a plain message when the file is not one. */
export function parseTelegramExport(json: unknown): ParsedChat {
  const root = json as { name?: unknown; messages?: unknown; chats?: { list?: unknown } } | null;
  const chats: { name: string; messages: Record<string, unknown>[] }[] = [];
  if (root && Array.isArray(root.messages)) chats.push({ name: typeof root.name === "string" ? root.name : "Chat", messages: root.messages as Record<string, unknown>[] });
  else if (root?.chats && Array.isArray(root.chats.list)) {
    for (const c of root.chats.list as { name?: unknown; messages?: unknown }[]) if (Array.isArray(c?.messages)) chats.push({ name: typeof c.name === "string" ? c.name : "Chat", messages: c.messages as Record<string, unknown>[] });
  }
  if (chats.length === 0) throw new Error("That doesn't look like a Telegram chat export. In Telegram Desktop, open the chat, choose Export chat history, pick the JSON format, and upload the result.json it makes.");

  const first = new Map<string, Call>();
  let messages = 0;
  for (const chat of chats) {
    for (const m of chat.messages) {
      if (!m || m.type !== "message") continue;
      messages++;
      const time = timeOf(m);
      if (time === null) continue;
      const caller = typeof m.from === "string" && m.from.trim() ? m.from.trim() : typeof m.from_id === "string" ? m.from_id : "Unknown";
      for (const mint of mintsIn(textOf(m))) {
        const had = first.get(mint);
        // The earliest mention is the call, wherever it was posted.
        if (!had || time < had.time) first.set(mint, { mint, time, caller, chat: chat.name });
      }
    }
  }
  const calls = [...first.values()].sort((a, b) => a.time - b.time);
  return { calls, messages, callers: new Set(calls.map((c) => c.caller)).size, name: chats[0].name };
}

export { isSolanaAddress };
