import type { PerpMarket } from "./markets.ts";
import type { LiveFill, LiveOrder, LiveSummary } from "./hyperliquid.ts";
import { maintenanceRateFor, type AccountView, type ClosedPerp, type PositionView, type Trim } from "./paper.ts";

/**
 * A live Hyperliquid account in the shape the perps screens already draw (the paper account's), so the same positions, history, order and close dialogs serve both.
 * A position's id is its market's name: Hyperliquid holds at most one position per market. Its stop and take profits are the trigger orders waiting on that market.
 */
export interface LiveAccountView extends AccountView {
  /** Everything in the account at current prices. */
  accountValue: number;
  marginUsed: number;
  /** What can be withdrawn or put into a new position now (also `balance`). */
  withdrawable: number;
}

/** Every market with a number trades live: Hyperliquid's own, and the stock markets (`xyz:`), whose margin is kept apart and moved by the order (see `runLiveAction`). */
export const tradesLive = (m: PerpMarket | undefined): m is PerpMarket & { asset: number } => Boolean(m && typeof m.asset === "number");

/** Whether a fill is of a perps market (spot fills are "@107" or "PURR/USDC"). */
const isPerp = (coin: string) => !coin.startsWith("@") && !coin.includes("/");

export function liveView(summary: LiveSummary, orders: LiveOrder[], fills: LiveFill[], markets: Map<string, PerpMarket>): LiveAccountView {
  const positions = summary.positions.map((p): PositionView => {
    const m = markets.get(p.coin);
    const mine = orders.filter((o) => o.coin === p.coin && o.reduceOnly && o.triggerPx !== null);
    const stop = mine.find((o) => o.tpsl === "sl");
    const trims: Trim[] = mine
      .filter((o) => o.tpsl === "tp")
      .map((o) => ({ px: o.triggerPx!, fraction: o.wholePosition || o.size >= p.size ? 1 : o.size / p.size }))
      .sort((a, b) => (p.side === "long" ? a.px - b.px : b.px - a.px));
    // When it opened: the newest fill that started it from nothing. Older than the fills Hyperliquid returns, it is not known (0).
    const opened = fills.find((f) => f.coin === p.coin && f.startPosition === 0);
    return {
      id: p.coin,
      market: p.coin,
      symbol: m?.symbol ?? p.coin,
      side: p.side,
      size: p.size,
      sizeAtOpen: p.size,
      entryPx: p.entryPx,
      leverage: p.leverage,
      marginIn: p.marginUsed,
      margin: p.marginUsed,
      openFee: 0,
      funding: p.funding,
      maintenanceRate: maintenanceRateFor(m?.maxLeverage ?? 20),
      stopPx: stop?.triggerPx ?? null,
      trims,
      openedAt: opened ? Math.floor(opened.time / 1000) : 0,
      fundingAt: 0,
      markPx: m?.markPx ?? null,
      liquidationPx: p.liquidationPx,
      unrealizedPnl: p.unrealizedPnl,
      roePct: p.roePct,
    };
  });

  // Finished trades: the fills that closed something, one row per order (an order can fill in several pieces).
  const byOrder = new Map<number, LiveFill[]>();
  for (const f of fills) {
    if (!isPerp(f.coin) || !(f.dir.startsWith("Close") || f.liquidation)) continue;
    byOrder.set(f.oid, [...(byOrder.get(f.oid) ?? []), f]);
  }
  const history = [...byOrder.values()].map((group): ClosedPerp => {
    const size = group.reduce((s, f) => s + f.size, 0);
    const exitPx = size > 0 ? group.reduce((s, f) => s + f.px * f.size, 0) / size : group[0].px;
    const closedPnl = group.reduce((s, f) => s + f.closedPnl, 0);
    const fees = group.reduce((s, f) => s + f.fee, 0);
    const side = /short/i.test(group[0].dir) ? "short" : "long";
    // The entry is what the realized result implies: for a long, exit less result per unit.
    const entryPx = size > 0 ? exitPx - (side === "long" ? 1 : -1) * (closedPnl / size) : exitPx;
    const time = Math.max(...group.map((f) => f.time));
    return {
      id: String(group[0].oid),
      market: group[0].coin,
      symbol: markets.get(group[0].coin)?.symbol ?? group[0].coin,
      side,
      size,
      entryPx,
      exitPx,
      // Neither the leverage nor the margin of a closed position is in its fills.
      leverage: 0,
      marginIn: 0,
      pnl: closedPnl - fees,
      fees,
      funding: 0,
      openedAt: 0,
      closedAt: Math.floor(time / 1000),
      reason: group.some((f) => f.liquidation) ? "liquidated" : "close",
    };
  });
  history.sort((a, b) => b.closedAt - a.closedAt);

  const unrealized = positions.reduce((s, p) => s + (p.unrealizedPnl ?? 0), 0);
  return {
    balance: summary.withdrawable,
    equity: summary.accountValue,
    totalPnl: unrealized,
    positions,
    history: history.slice(0, 100),
    startedAt: 0,
    accountValue: summary.accountValue,
    marginUsed: summary.marginUsed,
    withdrawable: summary.withdrawable,
  };
}
