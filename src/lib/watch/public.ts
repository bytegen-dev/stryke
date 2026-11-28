import type { ChainId } from "../chain/chains.ts";
import { pnlRanges, type PnlRange } from "./pnl.ts";
import type { Rules } from "../cotrader/rules.ts";
import type { PositionView, Watch } from "./types.ts";

/** What the page is told about a watch: no stored trades and no engine memory, just what it shows. */
export interface PublicWatch {
  id: string;
  /** The chain this wallet is watched on. */
  chain: ChainId;
  wallet: string;
  /** What the person calls it; empty when unnamed. */
  name: string;
  /** Whether the person signed a message proving control of this wallet. */
  imported: boolean;
  unit: Watch["unit"];
  rules: Rules;
  view: PositionView[];
  resultToday: number;
  /** What it made over the last 24 hours, 7 days and 30 days, in its unit (see pnl.ts). */
  pnl: Record<PnlRange, number>;
  /** When it was last checked (seconds since 1970), or null if never. */
  checkedAt: number | null;
  /** When the wallet last traded or received something (seconds since 1970), or null if nothing has been read. */
  lastActivityAt: number | null;
  /** The wallet's balance of the chain's own coin at the last check that could read it, or null. */
  nativeBalance: number | null;
  /** The wallet's stablecoins, in dollars, or null when it could not be read. */
  stableBalance: number | null;
  /** Why the last check could not finish, or null when it finished (or none has run yet). */
  lastError: string | null;
}

const lastActivity = (w: Watch): number | null => {
  const times = [...(w.state?.trades ?? []).map((t) => t.time), ...(w.state?.receives ?? []).map((r) => r.time)];
  return times.length ? Math.max(...times) : null;
};

/**
 * What a screen is told about a watch. Everything in it is a function of what was stored at the last sync, the P&L windows included: they end at the time of that sync, not
 * at the time of the request (there is no time argument, so `list.map(toPublic)` cannot pass an index in its place), so every screen shows the same figures for a wallet until the next sync, and a figure never moves just because time passed.
 */
export const toPublic = (w: Watch): PublicWatch => ({ id: w.id, chain: w.chain, wallet: w.wallet, name: w.name, imported: w.imported, unit: w.unit, rules: w.rules, view: w.view, resultToday: w.resultToday, pnl: pnlRanges(w.state?.trades ?? [], w.state?.receives ?? [], w.view, w.state?.checkedAt ?? Math.floor(Date.now() / 1000)), checkedAt: w.state?.checkedAt ?? null, lastActivityAt: lastActivity(w), nativeBalance: w.state?.nativeBalance ?? null, stableBalance: w.state?.stableBalance ?? null, lastError: w.state?.lastError ?? null });
