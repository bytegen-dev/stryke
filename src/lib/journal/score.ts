import { HORIZONS, SKIP_AFTER, type JournalEntry, type JournalScore } from "./types.ts";

/**
 * What a decision made or lost by a later price, in percent. `direction` is +1 for a decision that gains when the price rises and -1 for one that gains when it falls;
 * leverage multiplies the move, and a leveraged loss stops at the whole stake (-100). Null when either price is missing or zero, or the decision cannot be scored.
 */
export function returnPct(direction: 1 | -1 | 0, leverage: number | null, entry: number | null, later: number | null): number | null {
  if (direction === 0 || !entry || !later || entry <= 0 || later <= 0) return null;
  const move = ((later - entry) / entry) * 100 * direction * (leverage && leverage > 1 ? leverage : 1);
  return Math.max(move, -100);
}

/** Whether a score counts as a win: it made money. Null when it has no result. */
export const isWin = (s: JournalScore): boolean | null => (s.returnPct === null ? null : s.returnPct > 0);

/** The horizons that have passed for an entry and have no score yet, shortest first. */
export function dueHorizons(entry: Pick<JournalEntry, "createdAt" | "scores" | "direction">, nowMs: number): number[] {
  if (entry.direction === 0) return [];
  const have = new Set(entry.scores.map((s) => s.horizon));
  return HORIZONS.filter((h) => !have.has(h) && entry.createdAt + h * 1000 <= nowMs);
}

/** A suggestion nobody answered for long enough is called skipped. */
export const goneStale = (entry: Pick<JournalEntry, "status" | "createdAt">, nowMs: number): boolean => entry.status === "pending" && entry.createdAt + SKIP_AFTER * 1000 <= nowMs;

/** After this long past a horizon without a price, the score is recorded as missing instead of tried again (ms). */
export const GIVE_UP_AFTER_MS = 2 * 86_400_000;

/** The score for one horizon: what the decision would have made by then. A missing price gives a score with nulls, so it is not asked for again. */
export function scoreFor(entry: Pick<JournalEntry, "direction" | "leverage">, entryPrice: number | null, horizon: number, price: number | null, nowMs: number): JournalScore {
  return { horizon, at: nowMs, price, returnPct: returnPct(entry.direction, entry.leverage, entryPrice, price) };
}

/** What an entry did by its latest score, or null when none has a result yet. */
export function latestScore(entry: Pick<JournalEntry, "scores">): JournalScore | null {
  const scored = entry.scores.filter((s) => s.returnPct !== null);
  return scored.length ? scored.reduce((a, b) => (b.horizon > a.horizon ? b : a)) : null;
}
