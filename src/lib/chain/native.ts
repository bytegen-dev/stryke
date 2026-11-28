import type { Dropped, Trade } from "./types.ts";

/**
 * Gives the trades paid in a stablecoin their amount in the chain's money, at that coin's price when each happened, so everything after this (the positions, the fumble,
 * the totals) works in the chain's own money as before. A trade whose native price cannot be found is left out and counted as having no native leg.
 *
 * This is the one step a trade needs beyond what the chain printed, and it is the same on every chain: only the price of the native coin changes.
 */
export async function inNative(trades: Trade[], nativeUsd: (time: number) => Promise<number | null>, dropped: Dropped): Promise<Trade[]> {
  const out: Trade[] = [];
  for (const t of trades) {
    if (t.usd === undefined) {
      out.push(t);
      continue;
    }
    const price = await nativeUsd(t.time);
    if (price === null || !(price > 0)) {
      dropped.noSolLeg++;
      continue;
    }
    const { usd, ...rest } = t;
    out.push({ ...rest, amount: usd / price });
  }
  return out;
}
