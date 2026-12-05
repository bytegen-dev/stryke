import type { PaperPerpsAccount, ClosedPerp } from "../perps/paper.ts";
import type { PaperAccountView } from "./positions.ts";
import { usd } from "./program.ts";

/** What a trader calls a market: "TSLA" for "xyz:TSLA". */
export const symbolOf = (market: string, known?: Map<string, { symbol: string }>): string => known?.get(market)?.symbol ?? market.split(":").pop() ?? market;

/**
 * The demo account's perps in the shape the perps screens already use (src/lib/perps/paper.ts): its balance, its open positions (each one's id is its market, as there is
 * one per market), and the closes read from its history. The rules that price and show them (`viewAccount`, the liquidation price) then work as they did.
 */
export function demoPerpsAccount(view: PaperAccountView, history: ClosedPerp[], known?: Map<string, { symbol: string }>): PaperPerpsAccount {
  return {
    balance: usd(view.perpBalance),
    positions: view.perps.map((p) => ({
      id: p.market,
      market: p.market,
      symbol: symbolOf(p.market, known),
      side: p.side,
      size: p.size,
      sizeAtOpen: p.sizeAtOpen,
      entryPx: p.entryPx,
      leverage: p.leverage,
      marginIn: p.marginIn,
      margin: p.margin,
      openFee: p.openFee,
      funding: p.funding,
      maintenanceRate: p.maintenanceRate,
      stopPx: p.stopPx,
      trims: p.trims,
      openedAt: p.openedAt,
      fundingAt: p.fundingAt,
    })),
    history,
    address: view.address,
    tradeCount: view.tradeCount,
    startedAt: 0,
    seq: 0,
  };
}
