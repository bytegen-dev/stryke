import { hotMarkets as rank, type HotMarket } from "../perps/hot.ts";
import { getMarkets } from "../perps/markets.ts";
import { marketFlow } from "./tradeFlow.ts";

const FRESH_MS = 5_000;
let cache: { at: number; markets: HotMarket[] } | null = null;
let inFlight: Promise<HotMarket[]> | null = null;

async function load(): Promise<HotMarket[]> {
  const ranked = rank(await getMarkets());
  // What has been recorded of each one's trades (up to 30 minutes), for the buy against sell bar.
  return Promise.all(
    ranked.map(async (m) => {
      const flow = await marketFlow(m.name).catch(() => null);
      return { ...m, buyShare: flow?.buyShare ?? null, flowMinutes: flow?.minutes ?? null };
    }),
  );
}

/** The markets with the most trading over the last 24 hours, with the share of their recorded trades (up to 30 minutes) that were buys. Kept for a few seconds so many viewers cost Hyperliquid one read. */
export async function hotMarkets(): Promise<HotMarket[]> {
  if (!cache || Date.now() - cache.at > FRESH_MS) {
    inFlight ??= load().finally(() => (inFlight = null));
    try {
      cache = { at: Date.now(), markets: await inFlight };
    } catch (e) {
      if (!cache) throw e;
    }
  }
  return cache!.markets;
}
