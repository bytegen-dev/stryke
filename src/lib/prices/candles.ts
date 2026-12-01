import type { Candle } from "./types.ts";

/** The price in the candle that contains `time`, else the nearest candle before it, else the nearest after. Null with no candles. */
export function priceAt(candles: Candle[], time: number): number | null {
  if (!candles.length) return null;
  const sorted = [...candles].sort((a, b) => a.t - b.t);
  let best = sorted[0];
  for (const c of sorted) {
    if (c.t <= time) best = c;
    else break;
  }
  return best.c;
}
