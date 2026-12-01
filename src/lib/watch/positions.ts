import type { Receive, Trade } from "../chain/types.ts";

/**
 * What a wallet holds right now, worked out from its trades: each coin's tokens still held, what they cost, and when the holding began. Sells use up the oldest tokens
 * first (first in, first out), so a partly sold coin keeps the cost of the tokens that are left. Tokens that arrived with nothing paid (a transfer, an airdrop) are
 * held at a cost of zero: they are watched, but a percentage of nothing means nothing, so the percentage rules leave them alone.
 *
 * It also lists what each sell realized (its proceeds minus the cost of the tokens it used up), which is where "today's result" comes from.
 */

export interface OpenPosition {
  mint: string;
  /** Tokens still held, in whole tokens. */
  tokens: number;
  /** What those tokens cost, in the chain's own money. Zero when they were all received for free. */
  cost: number;
  /** When the holding began: the time of the oldest tokens still held (seconds since 1970). */
  openedAt: number;
  /** True when none of what is held was bought: it all arrived for nothing. */
  free: boolean;
}

export interface Realized {
  mint: string;
  signature: string;
  time: number;
  /** The chain's money received for the sell. */
  proceeds: number;
  /** What the tokens it used up cost, in the chain's money. Tokens with no known source (bought before the history starts) cost zero here, so their sale shows as all profit. */
  cost: number;
  /** The share of the sold tokens that were bought within the history, 0 to 1. The rest has no known cost: bought before the history starts, or received free (a transfer, an airdrop). */
  matched: number;
}

interface Lot {
  tokens: number;
  perToken: number;
  time: number;
  free: boolean;
}

const EPS = 1e-9;

export function openPositions(trades: Trade[], receives: Receive[]): { positions: OpenPosition[]; realized: Realized[] } {
  type Event = { time: number; kind: "buy" | "sell"; mint: string; tokens: number; amount: number; free: boolean; signature: string };
  const events: Event[] = [
    // A trade whose amount could not be worked out (not a finite number) has no known cost: it is counted like tokens that were received, so a NaN never reaches a cost, a value or an alert.
    ...trades.map((t) => ({ time: t.time, kind: t.side, mint: t.mint, tokens: t.tokens, amount: Number.isFinite(t.amount) ? t.amount : 0, free: t.side === "buy" && !Number.isFinite(t.amount), signature: t.signature })),
    ...receives.map((r) => ({ time: r.time, kind: "buy" as const, mint: r.mint, tokens: r.tokens, amount: 0, free: true, signature: r.signature })),
  ];
  // Oldest first; in the same second a buy comes before a sell.
  events.sort((a, b) => a.time - b.time || (a.kind === b.kind ? 0 : a.kind === "buy" ? -1 : 1));

  const lots = new Map<string, Lot[]>();
  const realized: Realized[] = [];
  for (const e of events) {
    const q = lots.get(e.mint) ?? [];
    if (e.kind === "buy") {
      if (e.tokens > EPS) q.push({ tokens: e.tokens, perToken: e.amount / e.tokens, time: e.time, free: e.free });
      lots.set(e.mint, q);
      continue;
    }
    let left = e.tokens;
    let cost = 0;
    let known = 0; // tokens used up that were bought (not received free)
    while (left > EPS && q.length) {
      const lot = q[0];
      const take = Math.min(lot.tokens, left);
      cost += take * lot.perToken;
      if (!lot.free) known += take;
      lot.tokens -= take;
      left -= take;
      if (lot.tokens <= EPS) q.shift();
    }
    realized.push({ mint: e.mint, signature: e.signature, time: e.time, proceeds: e.amount, cost, matched: e.tokens > EPS ? Math.min(1, Math.max(0, known / e.tokens)) : 1 });
  }

  const positions: OpenPosition[] = [];
  for (const [mint, q] of lots) {
    const held = q.filter((l) => l.tokens > EPS);
    if (held.length === 0) continue;
    positions.push({
      mint,
      tokens: held.reduce((s, l) => s + l.tokens, 0),
      cost: held.reduce((s, l) => s + l.tokens * l.perToken, 0),
      openedAt: Math.min(...held.map((l) => l.time)),
      free: held.every((l) => l.free),
    });
  }
  return { positions: positions.sort((a, b) => b.cost - a.cost), realized };
}
