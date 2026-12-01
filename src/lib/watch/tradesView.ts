import type { ChainId } from "../chain/chains.ts";
import type { TokenBrief } from "../tokens/batch.ts";
import { walletLabel } from "./name.ts";
import type { HistoryRow } from "./history.ts";
import type { PublicWatch } from "./public.ts";
import type { PositionView } from "./types.ts";
import type { Unit } from "../cotrader/rules.ts";

/** How the rows on the Trades screen are ordered. */
export type TradesSort = "value" | "gain" | "opened";

/** One thing a position can be asked to be before it is shown. A position has to pass every filter that is on. Trade history only respects the chain filter. */
export type TradesFilter = "profit" | "loss" | "free";

export interface TradesView {
  query: string;
  /** Chains to keep. Empty means every chain. */
  chains: ChainId[];
  sort: TradesSort;
  filters: TradesFilter[];
  /** Dead tokens (no recent price found) are left out of the open positions unless this is on. */
  showDead: boolean;
  /** Dust (a position worth less than half a dollar) is left out of the open positions unless this is on. */
  showDust: boolean;
  /** Positions the person hid from the list, each as `wallet:mint`. They come back with `showHidden`. */
  hidden: string[];
  showHidden: boolean;
}

export const DEFAULT_TRADES_VIEW: TradesView = { query: "", chains: [], sort: "value", filters: [], showDead: false, showDust: false, hidden: [], showHidden: false };

/** The key a hidden position is remembered by: the same token in two wallets is two positions. */
export const positionKey = (p: { wallet: string; mint: string }): string => `${p.wallet}:${p.mint}`;

/** A position whose token has no recent price: nothing is known about what it is worth. */
export const isDead = (p: { value: number | null }): boolean => p.value === null;

/** Below this many dollars a position is dust: a rounding remainder after a sell, or a few cents of a coin. */
export const DUST_USD = 0.5;

/** A position that has a price and is worth less than `DUST_USD`. One whose dollar worth cannot be worked out yet is not called dust. */
export const isDust = (p: { value: number | null; unit: Unit }, nativeUsd?: (unit: Unit) => number | null): boolean => {
  if (p.value === null || !nativeUsd) return false;
  const price = nativeUsd(p.unit);
  return price !== null && price > 0 && p.value * price < DUST_USD;
};

/** A position joined with the wallet and chain it belongs to. */
export type PositionRow = PositionView & { unit: Unit; wallet: string; walletName: string; chain: ChainId };
/** A trade history row joined with the wallet and chain it belongs to. */
export type TradeRow = HistoryRow & { unit: Unit; wallet: string; walletName: string; chain: ChainId };

type WalletWithHistory = PublicWatch & { history: HistoryRow[] };

/** Flattens each wallet's positions and trades into rows that carry the wallet and chain they came from. */
export function enrich(wallets: WalletWithHistory[]): { positions: PositionRow[]; history: TradeRow[] } {
  const positions: PositionRow[] = wallets.flatMap((w) => w.view.map((p) => ({ ...p, unit: w.unit, wallet: w.wallet, walletName: walletLabel(w), chain: w.chain })));
  const history: TradeRow[] = wallets.flatMap((w) => w.history.map((h) => ({ ...h, unit: w.unit, wallet: w.wallet, walletName: walletLabel(w), chain: w.chain }))).sort((a, b) => b.time - a.time);
  return { positions, history };
}

const matchesQuery = (mint: string, briefs: Record<string, TokenBrief>, q: string): boolean => {
  if (!q) return true;
  const b = briefs[mint];
  return mint.toLowerCase().includes(q) || (b?.symbol ?? "").toLowerCase().includes(q) || (b?.name ?? "").toLowerCase().includes(q);
};

const posPasses = (p: PositionRow, v: TradesView, nativeUsd?: (unit: Unit) => number | null): boolean => {
  if (v.chains.length && !v.chains.includes(p.chain)) return false;
  if (!v.showHidden && v.hidden.includes(positionKey(p))) return false;
  if (!v.showDead && isDead(p)) return false;
  if (!v.showDust && isDust(p, nativeUsd)) return false;
  for (const f of v.filters) {
    if (f === "profit" && !(p.gainPct !== null && p.gainPct > 0)) return false;
    if (f === "loss" && !(p.gainPct !== null && p.gainPct < 0)) return false;
    if (f === "free" && !p.free) return false;
  }
  return true;
};

const POS_SORT: Record<TradesSort, (a: PositionRow, b: PositionRow) => number> = {
  value: (a, b) => (b.value ?? -1) - (a.value ?? -1),
  gain: (a, b) => (b.gainPct ?? -Infinity) - (a.gainPct ?? -Infinity),
  opened: (a, b) => b.openedAt - a.openedAt,
};

/** The positions to show, filtered and ordered. */
export function applyPositions(positions: PositionRow[], v: TradesView, briefs: Record<string, TokenBrief>, nativeUsd?: (unit: Unit) => number | null): PositionRow[] {
  const q = v.query.trim().toLowerCase();
  return positions.filter((p) => posPasses(p, v, nativeUsd) && matchesQuery(p.mint, briefs, q)).sort(POS_SORT[v.sort]);
}

/** The trade history to show: only the chain filter and the search apply (trade history is always newest first). */
export function applyHistory(history: TradeRow[], v: TradesView, briefs: Record<string, TokenBrief>): TradeRow[] {
  const q = v.query.trim().toLowerCase();
  return history.filter((h) => (v.chains.length === 0 || v.chains.includes(h.chain)) && matchesQuery(h.mint, briefs, q));
}

/** How many things in the view differ from the plain list, for the badge on the filter button. */
export const tradesActiveCount = (v: TradesView): number => v.chains.length + v.filters.length + (v.showDead ? 1 : 0) + (v.showDust ? 1 : 0) + (v.showHidden ? 1 : 0) + (v.sort !== DEFAULT_TRADES_VIEW.sort ? 1 : 0) + (v.query.trim() !== "" ? 1 : 0);

/** How many positions pass one filter, so the dialog can say what each would leave. */
export const tradesFilterCount = (positions: PositionRow[], f: TradesFilter): number => positions.filter((p) => posPasses(p, { ...DEFAULT_TRADES_VIEW, filters: [f] })).length;

/** How many dead tokens there are among the positions (in the chains chosen), for the filter that shows them. */
export const deadCount = (positions: PositionRow[], v: TradesView = DEFAULT_TRADES_VIEW): number => positions.filter((p) => isDead(p) && (v.chains.length === 0 || v.chains.includes(p.chain))).length;

/** How many positions are dust (in the chains chosen), for the filter that shows them. */
export const dustCount = (positions: PositionRow[], nativeUsd: (unit: Unit) => number | null, v: TradesView = DEFAULT_TRADES_VIEW): number => positions.filter((p) => isDust(p, nativeUsd) && (v.chains.length === 0 || v.chains.includes(p.chain))).length;

/** How many positions the person hid (in the chains chosen), for the filter that shows them. */
export const hiddenCount = (positions: PositionRow[], v: TradesView = DEFAULT_TRADES_VIEW): number => positions.filter((p) => v.hidden.includes(positionKey(p)) && (v.chains.length === 0 || v.chains.includes(p.chain))).length;

/** Reads a saved view back, ignoring anything that is not one of ours. */
export function parseTradesView(raw: unknown): TradesView {
  const o = (raw && typeof raw === "object" ? raw : {}) as Record<string, unknown>;
  const sorts: TradesSort[] = ["value", "gain", "opened"];
  const filters: TradesFilter[] = ["profit", "loss", "free"];
  return {
    query: typeof o.query === "string" ? o.query : "",
    chains: Array.isArray(o.chains) ? (o.chains as unknown[]).filter((x): x is ChainId => typeof x === "string") : [],
    sort: sorts.includes(o.sort as TradesSort) ? (o.sort as TradesSort) : DEFAULT_TRADES_VIEW.sort,
    filters: Array.isArray(o.filters) ? filters.filter((f) => (o.filters as unknown[]).includes(f)) : [],
    showDead: o.showDead === true,
    showDust: o.showDust === true,
    hidden: Array.isArray(o.hidden) ? [...new Set((o.hidden as unknown[]).filter((x): x is string => typeof x === "string" && x.length < 200))].slice(0, 2000) : [],
    showHidden: o.showHidden === true,
  };
}
