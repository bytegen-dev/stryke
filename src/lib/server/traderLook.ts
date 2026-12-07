import { parseClearinghouse, parseFills } from "@/lib/perps/hyperliquid.ts";
import type { TraderLook } from "@/lib/agent/tools.ts";
import { hlInfo } from "@/lib/server/livePerps.ts";
import { searchTraders } from "@/lib/server/traders.ts";

/** One trader by address or name: the best match on the leaderboard, with what they hold and traded lately, read live from Hyperliquid. Null when none matches. */
export async function lookTrader(query: string): Promise<TraderLook | null> {
  const trader = (await searchTraders(query))[0];
  if (!trader) return null;
  const [state, fills] = await Promise.all([hlInfo<unknown>({ type: "clearinghouseState", user: trader.address }), hlInfo<unknown>({ type: "userFills", user: trader.address })]);
  return { trader, positions: parseClearinghouse(state).positions, fills: parseFills(fills).sort((a, b) => b.time - a.time).slice(0, 10) };
}
