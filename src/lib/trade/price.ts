import type { PriceSeries } from "../prices/prices.ts";
import { scoreCall, type CallOutcome } from "./score.ts";

/**
 * Prices a batch of calls: for each coin, its price history from the moment of the call (the same shared lookup the scanner uses, so a coin priced before is
 * not priced again), and how the call turned out (see score.ts). The page sends a few coins at a time and keeps asking until all are done, so no single request
 * has to wait on the free price sources for long.
 */

export type CallPrice =
  /** Priced, with how it turned out. */
  | { status: "ok"; outcome: CallOutcome }
  /** No price history could be found for the coin (often one that no longer trades). Not an error, and not a loss. */
  | { status: "unpriced" }
  /** There was no time left in this request: ask for it again. */
  | { status: "later" };

export interface PriceCallsDeps {
  /** A coin's candles from `from` to `now`, or null when no source has them. */
  prices: (mint: string, from: number, now: number) => Promise<PriceSeries | null>;
  now?: () => number;
  /** True when this request has no time left; the coins not yet priced come back as "later". */
  outOfTime?: () => boolean;
}

export async function priceCalls(calls: { mint: string; time: number }[], deps: PriceCallsDeps): Promise<Record<string, CallPrice>> {
  const now = deps.now ? deps.now() : Math.floor(Date.now() / 1000);
  const out: Record<string, CallPrice> = {};
  for (const c of calls) {
    if (deps.outOfTime?.()) {
      out[c.mint] = { status: "later" };
      continue;
    }
    const series = await deps.prices(c.mint, c.time, now);
    const outcome = series ? scoreCall(series.candles, c.time) : null;
    out[c.mint] = outcome ? { status: "ok", outcome } : { status: "unpriced" };
  }
  return out;
}
