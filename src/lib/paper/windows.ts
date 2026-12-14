import { PNL_RANGES, type PnlRange } from "../watch/pnl.ts";

/** Something closed: when (seconds since 1970) and what it made, in dollars. */
export interface Made {
  at: number | null;
  pnl: number;
}

/** Something still open: when it was opened and what it is up or down now. `pnl` is null while it has no price. */
export interface Held {
  openedAt: number;
  pnl: number | null;
}

/** The demo account's result over each window, measured as a watched wallet's is (see watch/pnl.ts): what was closed in the window, plus the gain so far on what was opened in it. */
export function demoWindows(closed: Made[], open: Held[], now: number): Record<PnlRange, number> {
  const out = {} as Record<PnlRange, number>;
  for (const { id, seconds } of PNL_RANGES) {
    const since = now - seconds;
    let sum = 0;
    for (const c of closed) if (c.at !== null && c.at >= since) sum += c.pnl;
    for (const h of open) if (h.pnl !== null && h.openedAt >= since) sum += h.pnl;
    out[id] = sum;
  }
  return out;
}
