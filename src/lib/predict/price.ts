import type { PredictMarket } from "./markets.ts";

/** Shares and prices are counted with 6 decimals on the program, as dollars are. */
export const SHARE_UNIT = 1_000_000;

/**
 * What one share costs to buy, or fetches when sold, in dollars: Polymarket's ask for a buy and its bid for a sale (a NO share is the other side of a YES share), or the
 * chance when a bid or an ask is missing. A demo order does not move the price. Never nothing and never a whole dollar, which the program refuses.
 */
export function sharePrice(m: Pick<PredictMarket, "chance" | "bid" | "ask">, side: "yes" | "no", action: "buy" | "sell"): number {
  const takesAsk = (side === "yes") === (action === "buy");
  const quoted = takesAsk ? m.ask : m.bid;
  const yes = quoted !== undefined && quoted > 0 && quoted < 1 ? quoted : m.chance;
  return Math.round(Math.min(0.999, Math.max(0.001, side === "yes" ? yes : 1 - yes)) * SHARE_UNIT) / SHARE_UNIT;
}

/** How many shares `dollars` buys at `price`, rounded down so the order never costs more than was asked. */
export const sharesFor = (dollars: number, price: number) => Math.floor((dollars / price) * 100) / 100;
