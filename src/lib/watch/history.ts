import type { Receive, Trade } from "../chain/types.ts";
import { openPositions } from "./positions.ts";

/** One line of a wallet's trade history, newest first on the Trades screen. */
export interface HistoryRow {
  kind: "buy" | "sell" | "received";
  mint: string;
  tokens: number;
  /** The chain's money spent (buy) or received (sell). Zero for tokens that arrived free. */
  amount: number;
  /** For a sell: what it made over what the tokens cost (first in, first out). Absent for everything else. */
  result?: number;
  time: number;
  signature: string;
  source?: string;
}

/** The most rows a wallet sends to the page. Older ones are still read and still count; they are just not listed. */
export const HISTORY_LIMIT = 200;

/** Turns what was read from the chain into the rows the Trades screen lists: buys, sells with what they made, and tokens received for nothing. */
export function tradeHistory(trades: Trade[], receives: Receive[], limit = HISTORY_LIMIT): HistoryRow[] {
  const { realized } = openPositions(trades, receives);
  const made = new Map(realized.map((r) => [`${r.signature}|${r.mint}`, r.proceeds - r.cost]));
  const rows: HistoryRow[] = [
    ...trades.map((t): HistoryRow => ({ kind: t.side, mint: t.mint, tokens: t.tokens, amount: t.amount, time: t.time, signature: t.signature, source: t.source, ...(t.side === "sell" ? { result: made.get(`${t.signature}|${t.mint}`) } : {}) })),
    ...receives.map((r): HistoryRow => ({ kind: "received", mint: r.mint, tokens: r.tokens, amount: 0, time: r.time, signature: r.signature })),
  ];
  return rows.sort((a, b) => b.time - a.time).slice(0, limit);
}

/** One trade, from opening a position to closing it: what went in, what came out, and when. */
export interface ClosedTrade {
  mint: string;
  /** What the buys in it cost, and what the sells brought in (the chain's money). */
  invested: number;
  received: number;
  /** What it made: received minus invested. */
  result: number;
  /** The gain in percent of what was invested, or null when nothing was invested (the tokens arrived free). */
  pct: number | null;
  /** Seconds since 1970: the first buy that opened it, and the sell that closed it. */
  openedAt: number;
  closedAt: number;
  buys: number;
  sells: number;
  /** The signature of the sell that closed it. */
  signature: string;
}

/**
 * The trades a wallet has finished: for each token, a trade starts when the wallet goes from holding none to holding some and ends when it is back to none, however many buys
 * and sells were in between. A position still open is not a finished trade, and sells of tokens whose purchase is not in the record are left out. Newest first.
 */
export function closedTrades(trades: Trade[], receives: Receive[], limit = HISTORY_LIMIT): ClosedTrade[] {
  type Event = { time: number; kind: "buy" | "sell"; mint: string; tokens: number; amount: number; free: boolean; signature: string };
  const events: Event[] = [
    ...trades.map((t) => ({ time: t.time, kind: t.side, mint: t.mint, tokens: t.tokens, amount: Number.isFinite(t.amount) ? t.amount : 0, free: false, signature: t.signature })),
    ...receives.map((r) => ({ time: r.time, kind: "buy" as const, mint: r.mint, tokens: r.tokens, amount: 0, free: true, signature: r.signature })),
  ];
  // Oldest first; in the same second a buy comes before a sell (as in openPositions).
  events.sort((a, b) => a.time - b.time || (a.kind === b.kind ? 0 : a.kind === "buy" ? -1 : 1));
  type Cycle = { openedAt: number; held: number; tokensIn: number; invested: number; received: number; buys: number; sells: number };
  const open = new Map<string, Cycle>();
  const done: ClosedTrade[] = [];
  for (const e of events) {
    let c = open.get(e.mint);
    if (e.kind === "buy") {
      if (!(e.tokens > 1e-9)) continue;
      if (!c) open.set(e.mint, (c = { openedAt: e.time, held: 0, tokensIn: 0, invested: 0, received: 0, buys: 0, sells: 0 }));
      c.held += e.tokens;
      c.tokensIn += e.tokens;
      c.invested += e.amount;
      c.buys++;
      continue;
    }
    if (!c) continue; // a sell of tokens that were never seen coming in
    c.held -= e.tokens;
    c.received += Number.isFinite(e.amount) ? e.amount : 0;
    c.sells++;
    if (c.held <= Math.max(1e-9, c.tokensIn * 1e-6)) {
      const result = c.received - c.invested;
      done.push({ mint: e.mint, invested: c.invested, received: c.received, result, pct: c.invested > 0 ? (result / c.invested) * 100 : null, openedAt: c.openedAt, closedAt: e.time, buys: c.buys, sells: c.sells, signature: e.signature });
      open.delete(e.mint);
    }
  }
  return done.sort((a, b) => b.closedAt - a.closedAt).slice(0, limit);
}
