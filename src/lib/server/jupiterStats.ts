import { solanaRpc } from "../chain/solanaRpc.ts";
import { getJupiterMarkets } from "../perps/jupiter.ts";
import { CUSTODY, LIVE_MARKETS, type LiveMarket } from "../perps/jupiterLive.ts";
import { parseCustody, type JupStats } from "../perps/jupiterStats.ts";

let cached: { at: number; stats: Partial<Record<LiveMarket, JupStats>> } | null = null;
const FRESH_MS = 20_000;

/** The pool's stats for SOL, ETH and BTC, read from the chain at most every twenty seconds for everyone. Null when the chain or the prices can't be read. */
export async function getJupiterStats(): Promise<Partial<Record<LiveMarket, JupStats>> | null> {
  if (cached && Date.now() - cached.at < FRESH_MS) return cached.stats;
  const res = await solanaRpc<{ value: ({ data: [string, string] } | null)[] }>("mainnet", "getMultipleAccounts", [LIVE_MARKETS.map((m) => CUSTODY[m].custody), { encoding: "base64" }], 10_000);
  if (!res) return cached?.stats ?? null;
  let prices: Map<string, number>;
  try {
    prices = new Map((await getJupiterMarkets()).map((m) => [m.name, m.markPx]));
  } catch {
    return cached?.stats ?? null;
  }
  const stats: Partial<Record<LiveMarket, JupStats>> = {};
  LIVE_MARKETS.forEach((m, i) => {
    const acc = res.value[i];
    const parsed = acc ? parseCustody(Buffer.from(acc.data[0], "base64"), prices.get(m) ?? 0) : null;
    if (parsed) stats[m] = parsed;
  });
  cached = { at: Date.now(), stats };
  return stats;
}
