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
