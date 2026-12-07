/**
 * Hyperliquid's public leaderboard (stats-data.hyperliquid.xyz): every trading account with its value and, for the last day, week, month and all time, its profit, its
 * return on the account and its volume. This reads a row of it and ranks the rows. Pure: no network, so each rule is tested on its own.
 */

export type Window = "day" | "week" | "month" | "allTime";
export const WINDOWS: Window[] = ["day", "week", "month", "allTime"];
export type TraderSort = "pnl" | "roi";

export interface Trader {
  /** The account's address (lowercase). */
  address: string;
  /** The name the trader gave it on Hyperliquid, or empty. */
  name: string;
  accountValue: number;
  pnl: Record<Window, number>;
  /** Profit as a share of the account (0.25 is 25%). */
  roi: Record<Window, number>;
  volume: Record<Window, number>;
}

const num = (v: unknown): number => {
  const n = typeof v === "string" ? Number(v) : typeof v === "number" ? v : NaN;
  return Number.isFinite(n) ? n : 0;
};

/** One leaderboard row as a trader, or null when it has no usable address. */
export function parseTrader(row: unknown): Trader | null {
  const r = row as { ethAddress?: unknown; displayName?: unknown; accountValue?: unknown; windowPerformances?: unknown } | null;
  if (!r || typeof r.ethAddress !== "string" || !/^0x[0-9a-fA-F]{40}$/.test(r.ethAddress)) return null;
  const perf = new Map<string, { pnl?: unknown; roi?: unknown; vlm?: unknown }>();
  if (Array.isArray(r.windowPerformances)) for (const e of r.windowPerformances) if (Array.isArray(e) && typeof e[0] === "string" && e[1] && typeof e[1] === "object") perf.set(e[0], e[1]);
  const by = (pick: "pnl" | "roi" | "vlm") => Object.fromEntries(WINDOWS.map((w) => [w, num(perf.get(w)?.[pick])])) as Record<Window, number>;
  return { address: r.ethAddress.toLowerCase(), name: typeof r.displayName === "string" ? r.displayName.trim().slice(0, 40) : "", accountValue: num(r.accountValue), pnl: by("pnl"), roi: by("roi"), volume: by("vlm") };
}

/** An account that shows more profit than this many times what it holds now has moved its money out (or is a vault): its numbers say nothing about what could be copied. */
const MAX_PROFIT_MULTIPLE = 30;

/**
 * The best traders for a window. A trader is left out when their account is below `minValue` (a tiny account's return means nothing), when they did not trade in the
 * window (no volume), or when their profit is out of all proportion to the account. Sorted by profit or by return, best first, and cut to `limit`.
 */
export function rankTraders(traders: Trader[], o: { window: Window; sort: TraderSort; minValue?: number; limit?: number }): Trader[] {
  const min = o.minValue ?? 1_000;
  return traders
    .filter((t) => t.accountValue >= min && t.volume[o.window] > 0 && t.pnl[o.window] <= t.accountValue * MAX_PROFIT_MULTIPLE)
    .sort((a, b) => (o.sort === "roi" ? b.roi[o.window] - a.roi[o.window] : b.pnl[o.window] - a.pnl[o.window]))
    .slice(0, o.limit ?? 50);
}
