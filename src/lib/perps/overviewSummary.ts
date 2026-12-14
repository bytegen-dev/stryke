import { demoWindows } from "../paper/windows.ts";
import type { PnlRange } from "../watch/pnl.ts";

export interface PerpsFigures {
  value: number;
  open: number;
  unrealized: number;
  pnl: Record<PnlRange, number> | null;
}

/**
 * Jupiter's open positions as the Overview counts them: each is worth its collateral plus what it is up or down. The wallet's free USDC is left out, since it is
 * already counted with the wallet. Jupiter gives no closed trades here, so a window holds only the gain on positions opened in it.
 */
export function jupiterFigures(positions: { collateralUsd: number; openedAt: number; unrealizedPnl: number | null }[], now: number): PerpsFigures {
  const unrealized = positions.reduce((s, p) => s + (p.unrealizedPnl ?? 0), 0);
  const value = positions.reduce((s, p) => s + p.collateralUsd, 0) + unrealized;
  return { value, open: positions.length, unrealized, pnl: demoWindows([], positions.map((p) => ({ openedAt: p.openedAt, pnl: p.unrealizedPnl })), now) };
}

export function addPerps(a: PerpsFigures, b: PerpsFigures): PerpsFigures {
  const windows = (x: PerpsFigures["pnl"], y: PerpsFigures["pnl"]) => (x && y ? { "24h": x["24h"] + y["24h"], "7d": x["7d"] + y["7d"], "30d": x["30d"] + y["30d"] } : (x ?? y));
  return { value: a.value + b.value, open: a.open + b.open, unrealized: a.unrealized + b.unrealized, pnl: windows(a.pnl, b.pnl) };
}
