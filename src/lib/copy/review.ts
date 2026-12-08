import type { CopyEvent } from "./store.ts";
import { readDir } from "../perps/copy.ts";
import type { PerpProposal } from "../agent/perpTrade.ts";

/** The name a trader knows a market by: Hyperliquid's name without the venue in front of it ("xyz:TSLA" is TSLA). */
const symbolOf = (market: string) => market.split(":").pop() || market;

/** The orders of a waiting copy as the order dialogs take them, one after another (a trader who flips a position closes one side and opens the other). A practice copy is placed on the person's demo account, a live one on their Hyperliquid account. */
export function reviewProposals(e: Pick<CopyEvent, "orders" | "dir" | "side">, live: boolean): PerpProposal[] {
  const closes = readDir(e.dir)?.closes ?? (e.side === "short" ? "short" : "long");
  return e.orders.map((o) =>
    o.action === "open"
      ? { kind: "perp", live, action: "open", market: o.market, symbol: symbolOf(o.market), side: o.side, margin: o.margin, leverage: o.leverage }
      : { kind: "perp", live, action: "close", market: o.market, symbol: symbolOf(o.market), side: closes, fraction: o.fraction },
  );
}
