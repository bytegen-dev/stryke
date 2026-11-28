import type { Receive, Trade } from "../chain/types.ts";
import { openPositions } from "./positions.ts";
import type { PositionView } from "./types.ts";

/** The windows the profit and loss can be read over. */
export type PnlRange = "24h" | "7d" | "30d";

export const PNL_RANGES: { id: PnlRange; label: string; seconds: number }[] = [
  { id: "24h", label: "24h", seconds: 86_400 },
  { id: "7d", label: "7d", seconds: 7 * 86_400 },
  { id: "30d", label: "30d", seconds: 30 * 86_400 },
];

/**
 * What a wallet made over each window ending now, in the chain's own money: what its sells in the window realized (proceeds minus what the tokens cost, first in first out),
 * plus the gain so far on the positions it opened in the window. The same measure as "today", over a window that slides, except that a sell counts only for the tokens
 * whose cost is known. A position with no price yet adds nothing.
 */
export function pnlRanges(trades: Trade[], receives: Receive[], view: PositionView[], now: number): Record<PnlRange, number> {
  const { realized } = openPositions(trades, receives);
  const out = {} as Record<PnlRange, number>;
  for (const { id, seconds } of PNL_RANGES) {
    const since = now - seconds;
    let sum = 0;
    // Only the part of a sell whose cost is known counts: tokens with no known purchase would otherwise show their whole sale as profit.
    for (const r of realized) if (r.time >= since) sum += r.proceeds * r.matched - r.cost;
    for (const v of view) if (v.value !== null && v.openedAt >= since) sum += v.value - v.cost;
    out[id] = sum;
  }
  return out;
}
