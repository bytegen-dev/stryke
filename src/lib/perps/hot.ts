import type { PerpMarket } from "./markets.ts";

/** A market that is busy right now: its price, how far it moved over the last 24 hours, and what was traded and is open. */
export interface HotMarket {
  name: string;
  symbol: string;
  markPx: number;
  /** The move over 24 hours in percent, or null when there is no price from a day ago. */
  changePct: number | null;
  volumeUsd: number;
  openInterestUsd: number;
  /** The share of the recorded trades that were buys, 0 to 100 by dollars, or null when none are recorded yet. Filled in by the server. */
  buyShare: number | null;
  /** How many minutes (up to 30) the recorded trades cover. Filled in by the server. */
  flowMinutes: number | null;
}

/** The markets with the most dollars traded over the last 24 hours, busiest first. Markets nobody traded are left out. Pure. */
export function hotMarkets(markets: PerpMarket[], limit = 8): HotMarket[] {
  return markets
    .filter((m) => m.dayVolumeUsd > 0)
    .sort((a, b) => b.dayVolumeUsd - a.dayVolumeUsd)
    .slice(0, limit)
    .map((m) => ({ name: m.name, symbol: m.symbol, markPx: m.markPx, changePct: m.prevDayPx ? (m.markPx / m.prevDayPx - 1) * 100 : null, volumeUsd: m.dayVolumeUsd, openInterestUsd: m.openInterestUsd, buyShare: null, flowMinutes: null }));
}

/** The share of a market's latest trades (`recentTrades`) that were buys, by dollars, 0 to 100. Null when there is nothing to read. Pure. */
export function buyShare(trades: unknown): number | null {
  if (!Array.isArray(trades)) return null;
  let buy = 0;
  let total = 0;
  for (const t of trades) {
    const x = t as { side?: unknown; px?: unknown; sz?: unknown } | null;
    const value = Number(x?.px) * Number(x?.sz);
    if (!x || !Number.isFinite(value) || value <= 0 || (x.side !== "B" && x.side !== "A")) continue;
    total += value;
    if (x.side === "B") buy += value;
  }
  return total > 0 ? (buy / total) * 100 : null;
}

/** How many seconds the latest trades (`recentTrades`) cover, from the oldest to the newest. Null when there are fewer than two timestamps. Pure. */
export function tradesSpanSeconds(trades: unknown): number | null {
  if (!Array.isArray(trades)) return null;
  const times = trades.map((t) => Number((t as { time?: unknown } | null)?.time)).filter((n) => Number.isFinite(n) && n > 0);
  if (times.length < 2) return null;
  return Math.max(1, Math.round((Math.max(...times) - Math.min(...times)) / 1000));
}
