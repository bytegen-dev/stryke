import type { Candle } from "../prices/types.ts";
import type { Call } from "./telegram.ts";

/**
 * How a call turned out, from the coin's price history after it: what it was at the call, how high it went and when, where it ended, how low it dipped, and what
 * following a few simple exit rules would have returned. Everything is a multiple of the price at the call (2 means doubled, 0.5 means halved).
 *
 * The prices are candles, which are coarse for an old call (an hour or more wide), so the entry is the price just before the call's candle began and the high and low
 * include that candle. The results are what happened, with hindsight: they say how a caller's calls did, not what the next one will do.
 */

/** Take-profit multiples tried, and `null` for "never sell, hold to the end". */
export const TAKE_PROFITS: (number | null)[] = [1.5, 2, 3, 5, null];
/** Stop-loss levels tried, as a multiple of the entry price, and `null` for no stop. */
export const STOPS: (number | null)[] = [null, 0.7, 0.5];

export const ruleKey = (tp: number | null, sl: number | null) => `${tp ?? "hold"}|${sl ?? "none"}`;

export interface CallOutcome {
  /** The price at the call, in dollars. */
  entry: number;
  /** The highest the price went afterwards, as a multiple of the entry, and when (seconds since 1970). */
  peak: number;
  peakAt: number;
  /** The last price in the history, as a multiple of the entry. */
  now: number;
  /** The lowest it went afterwards, as a multiple of the entry. */
  low: number;
  /** What each exit rule returned, as a multiple of the entry, by `ruleKey`. A stop is taken first when a candle reaches both its stop and its target. */
  exits: Record<string, number>;
}

/** The outcome of a call made at `callTime`, or null when there are no candles or no usable price. */
export function scoreCall(candles: Candle[], callTime: number): CallOutcome | null {
  const sorted = [...candles].filter((c) => c.h > 0 && c.c > 0).sort((a, b) => a.t - b.t);
  if (sorted.length === 0) return null;
  // The candle the call falls in, and the price before it began (the call's own candle already holds later prices).
  let i = 0;
  for (let k = 0; k < sorted.length; k++) {
    if (sorted[k].t <= callTime) i = k;
    else break;
  }
  const entry = i > 0 ? sorted[i - 1].c : sorted[i].c;
  if (!(entry > 0)) return null;
  const after = sorted.slice(i);
  let peak = 0;
  let peakAt = after[0].t;
  let low = Infinity;
  for (const c of after) {
    if (c.h > peak) {
      peak = c.h;
      peakAt = c.t;
    }
    if (c.l > 0 && c.l < low) low = c.l;
  }
  const last = after[after.length - 1].c;
  const exits: Record<string, number> = {};
  for (const tp of TAKE_PROFITS) {
    for (const sl of STOPS) {
      let out = last / entry;
      for (const c of after) {
        if (sl !== null && c.l <= entry * sl) {
          out = sl;
          break;
        }
        if (tp !== null && c.h >= entry * tp) {
          out = tp;
          break;
        }
      }
      exits[ruleKey(tp, sl)] = out;
    }
  }
  return { entry, peak: peak / entry, peakAt, now: last / entry, low: (Number.isFinite(low) ? low : last) / entry, exits };
}

export interface ScoredCall extends Call {
  /** Null when the coin could not be priced (often a coin that no longer trades). */
  outcome: CallOutcome | null;
}

const median = (xs: number[]): number => {
  if (xs.length === 0) return 0;
  const s = [...xs].sort((a, b) => a - b);
  const mid = Math.floor(s.length / 2);
  return s.length % 2 ? s[mid] : (s[mid - 1] + s[mid]) / 2;
};

export interface CallerStats {
  caller: string;
  /** Calls made, and how many of them could be priced. Every figure below is over the priced ones. */
  calls: number;
  priced: number;
  /** How many reached at least double the price at the call. */
  doubled: number;
  /** The middle call's best price, and where it ended, as multiples of the entry. */
  medianPeak: number;
  medianNow: number;
  /** How many ended below 30% of the price at the call (a rug, or a long bleed). */
  rugged: number;
  /** The middle number of hours from the call to its best price. */
  medianHoursToPeak: number;
}

/** Each caller's record, the most priced calls first. */
export function callerStats(scored: ScoredCall[]): CallerStats[] {
  const by = new Map<string, ScoredCall[]>();
  for (const c of scored) by.set(c.caller, [...(by.get(c.caller) ?? []), c]);
  const out: CallerStats[] = [];
  for (const [caller, list] of by) {
    const priced = list.filter((c) => c.outcome);
    const o = priced.map((c) => c.outcome!);
    out.push({
      caller,
      calls: list.length,
      priced: priced.length,
      doubled: o.filter((x) => x.peak >= 2).length,
      medianPeak: median(o.map((x) => x.peak)),
      medianNow: median(o.map((x) => x.now)),
      rugged: o.filter((x) => x.now < 0.3).length,
      medianHoursToPeak: median(priced.map((c) => Math.max(0, (c.outcome!.peakAt - c.time) / 3600))),
    });
  }
  return out.sort((a, b) => b.priced - a.priced || b.medianPeak - a.medianPeak);
}

export interface RuleResult {
  /** The take-profit multiple (null: hold) and stop level (null: none). */
  tp: number | null;
  sl: number | null;
  /** The average and middle return over the priced calls, as multiples of what was put in (1.2 is a 20% gain). */
  average: number;
  median: number;
  /** The share of calls that ended above what was put in. */
  winRate: number;
  calls: number;
}

/** Every exit rule's result over the priced calls, best average first. `hold` is just holding to the end (no target, no stop), the thing to beat. */
export function ruleResults(scored: ScoredCall[]): { rules: RuleResult[]; hold: RuleResult | null } {
  const o = scored.filter((c) => c.outcome).map((c) => c.outcome!);
  if (o.length === 0) return { rules: [], hold: null };
  const rules: RuleResult[] = [];
  for (const tp of TAKE_PROFITS) {
    for (const sl of STOPS) {
      const xs = o.map((x) => x.exits[ruleKey(tp, sl)]);
      rules.push({ tp, sl, average: xs.reduce((a, b) => a + b, 0) / xs.length, median: median(xs), winRate: xs.filter((x) => x > 1).length / xs.length, calls: xs.length });
    }
  }
  rules.sort((a, b) => b.average - a.average);
  return { rules, hold: rules.find((r) => r.tp === null && r.sl === null) ?? null };
}

/** A rule in words: "Sell at 2x, stop at -30%", "Hold". */
export function describeRule(tp: number | null, sl: number | null): string {
  const sell = tp === null ? "Hold, never sell" : `Sell at ${tp}x`;
  const stop = sl === null ? "no stop" : `stop at -${Math.round((1 - sl) * 100)}%`;
  return tp === null && sl === null ? sell : `${sell}, ${stop}`;
}
