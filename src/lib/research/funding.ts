import type { PerpMarket } from "../perps/markets.ts";

/** One market on one venue, as the monitor compares it. */
export interface VenueQuote {
  venue: "hyperliquid" | "jupiter" | "phoenix";
  /** The name the market has on its own venue (for example "jup:SOL"). */
  name: string;
  /** Funding for a year if the current hourly rate held: a percent. Positive means longs pay shorts. */
  fundingApr: number;
  /** How far the mark price is from the oracle (index) price, in percent. Positive is a premium. */
  basisPct: number;
  openInterestUsd: number;
  dayVolumeUsd: number;
}

export interface FundingRow {
  /** The coin, for example "SOL". */
  symbol: string;
  quotes: VenueQuote[];
  /** The widest gap in annual funding between two venues, in percentage points. Null when only one venue lists the coin. */
  spreadPts: number | null;
  /** The venue paying the most to longs (go short there) and the one paying the least (go long there). */
  shortOn: string | null;
  longOn: string | null;
}

/** Hours in a year, for turning an hourly funding rate into a yearly figure. */
export const HOURS_PER_YEAR = 24 * 365;

/** The yearly funding, in percent, of an hourly rate given as a fraction (0.0000125 is 0.00125% an hour). */
export const fundingApr = (hourly: number): number => hourly * HOURS_PER_YEAR * 100;

/** The mark's distance from the oracle price, in percent. Zero when there is no oracle price to compare with. */
export const basisPct = (mark: number, oracle: number): number => (oracle > 0 && mark > 0 ? ((mark - oracle) / oracle) * 100 : 0);

/** Venues smaller than this in open interest are left out of a comparison: a thin market's funding is noise, not an opening. */
export const MIN_OI_USD = 50_000;

const quote = (venue: VenueQuote["venue"], m: PerpMarket): VenueQuote => ({
  venue,
  name: m.name,
  fundingApr: fundingApr(m.fundingHourly),
  basisPct: basisPct(m.markPx, m.oraclePx),
  openInterestUsd: m.openInterestUsd,
  dayVolumeUsd: m.dayVolumeUsd,
});

/** The market's coin without its exchange or venue prefix ("xyz:TSLA" and "jup:SOL" are TSLA and SOL), upper case. */
export const symbolOf = (m: PerpMarket): string => (m.symbol || m.name).replace(/^[a-z]+:/i, "").toUpperCase();

/**
 * The venues' markets grouped by coin, with the gap in funding between the venues that list it. Markets under `minOi` of open interest are left out, so a thin book never
 * sets the spread. Sorted by the widest gap, then by open interest.
 */
export function compareFunding(by: Record<VenueQuote["venue"], PerpMarket[]>, minOi = MIN_OI_USD): FundingRow[] {
  const groups = new Map<string, VenueQuote[]>();
  for (const venue of ["hyperliquid", "jupiter", "phoenix"] as const) {
    for (const m of by[venue] ?? []) {
      if (!(m.openInterestUsd >= minOi) || !Number.isFinite(m.fundingHourly)) continue;
      const key = symbolOf(m);
      const list = groups.get(key) ?? [];
      // One line per venue and coin: a venue with two markets for a coin keeps the busier.
      const at = list.findIndex((q) => q.venue === venue);
      const q = quote(venue, m);
      if (at === -1) list.push(q);
      else if (q.openInterestUsd > list[at].openInterestUsd) list[at] = q;
      groups.set(key, list);
    }
  }
  const rows: FundingRow[] = [...groups].map(([symbol, quotes]) => {
    const sorted = [...quotes].sort((a, b) => a.fundingApr - b.fundingApr);
    const multi = sorted.length > 1;
    return {
      symbol,
      quotes: quotes.sort((a, b) => b.openInterestUsd - a.openInterestUsd),
      spreadPts: multi ? sorted[sorted.length - 1].fundingApr - sorted[0].fundingApr : null,
      shortOn: multi ? sorted[sorted.length - 1].name : null,
      longOn: multi ? sorted[0].name : null,
    };
  });
  return rows.sort((a, b) => (b.spreadPts ?? -1) - (a.spreadPts ?? -1) || Math.max(...b.quotes.map((q) => q.openInterestUsd)) - Math.max(...a.quotes.map((q) => q.openInterestUsd)));
}

/** Whether a row's gap is wide enough to call out: at least `thresholdPts` of yearly funding between two venues. */
export const diverges = (row: FundingRow, thresholdPts: number): boolean => row.spreadPts !== null && row.spreadPts >= thresholdPts;
