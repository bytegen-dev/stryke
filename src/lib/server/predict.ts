import { polymarketById, polymarketMarkets } from "./polymarket.ts";
import type { PredictMarket } from "../predict/markets.ts";

/** The most questions read one by one in a request: what an account can hold. */
export const MAX_HELD = 20;

/** Polymarket's open questions, plus those in `held` (questions someone holds shares in), which may be ended or decided. */
export async function predictState(held: string[] = []): Promise<{ markets: PredictMarket[] }> {
  const open = await polymarketMarkets();
  const have = new Set(open.map((m) => m.id));
  const missing = [...new Set(held)].filter((id) => !have.has(id)).slice(0, MAX_HELD);
  const extra = await Promise.all(missing.map((id) => polymarketById(id).catch(() => null)));
  return { markets: [...open, ...extra.flatMap((x) => (x ? [x.market] : []))] };
}
