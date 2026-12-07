import { walletLabel } from "./name.ts";
import type { PublicWatch } from "./public.ts";

/** How the wallets on the Watch screen are ordered. */
export type Sort = "value" | "activity" | "added";

/** One thing a wallet can be asked to be before it is shown. A wallet has to pass every filter that is on. */
export type Filter = "positions" | "up" | "down" | "norules" | "reading";

export interface View {
  query: string;
  sort: Sort;
  filters: Filter[];
  /** Wallet ids the person has hidden from the list. They are still watched and still raise alerts. */
  hidden: string[];
  showHidden: boolean;
  /** Wallet ids in the order the person arranged them. Wallets not in it (added since) come after, in the order they were added. */
  order: string[];
}

export const DEFAULT_VIEW: View = { query: "", sort: "added", filters: [], hidden: [], showHidden: false, order: [] };

/** What a wallet is worth: its balance of the chain's own coin plus the coins it holds, where they could be priced. */
export const portfolioValue = (w: PublicWatch): number => (w.nativeBalance ?? 0) + w.view.reduce((s, p) => s + (p.value ?? 0), 0);

const rulesOn = (w: PublicWatch): number => {
  const r = w.rules;
  return [r.stopAlertPct, r.giveBackPct, r.dailyTarget, r.dailyMaxLoss].filter((v) => v !== undefined).length + (r.trims && r.trims.length > 0 ? 1 : 0) + (r.depositAlerts !== false ? 1 : 0) + (r.holderAlerts !== false ? 1 : 0);
};

const PASSES: Record<Filter, (w: PublicWatch) => boolean> = {
  positions: (w) => w.view.length > 0,
  up: (w) => w.resultToday > 0,
  down: (w) => w.resultToday < 0,
  norules: (w) => rulesOn(w) === 0,
  reading: (w) => w.checkedAt === null,
};

/** How many things in the view differ from the plain list (sort, filters, hidden wallets shown), for the badge on the Options button. */
export const activeCount = (v: View): number => (v.sort !== DEFAULT_VIEW.sort ? 1 : 0) + v.filters.length + (v.showHidden ? 1 : 0);

/** The wallets to show, in order. `added` keeps the order they came in (oldest first), `value` puts the biggest first, `activity` the one that traded last first. */
export function applyView(watches: PublicWatch[], v: View): PublicWatch[] {
  const q = v.query.trim().toLowerCase();
  const hidden = new Set(v.hidden);
  const shown = watches.filter((w) => (v.showHidden || !hidden.has(w.id)) && v.filters.every((f) => PASSES[f](w)) && (q === "" || walletLabel(w).toLowerCase().includes(q) || w.wallet.toLowerCase().includes(q)));
  const placed = new Map(v.order.map((id, i) => [id, i]));
  const order = new Map(watches.map((w, i) => [w.id, (placed.get(w.id) ?? v.order.length) * 100000 + i]));
  const by: Record<Sort, (a: PublicWatch, b: PublicWatch) => number> = {
    added: (a, b) => order.get(a.id)! - order.get(b.id)!,
    value: (a, b) => portfolioValue(b) - portfolioValue(a),
    activity: (a, b) => (b.lastActivityAt ?? -1) - (a.lastActivityAt ?? -1),
  };
  return shown.sort((a, b) => by[v.sort](a, b) || order.get(a.id)! - order.get(b.id)!);
}

/** The order after moving one wallet to a place in the list as it is now shown (`to` is an index among `ids`). Everything else keeps its place. */
export function moveWallet(ids: string[], id: string, to: number): string[] {
  const from = ids.indexOf(id);
  if (from < 0) return ids;
  const next = ids.filter((x) => x !== id);
  next.splice(Math.max(0, Math.min(to, next.length)), 0, id);
  return next;
}

/** Reads a saved view back, ignoring anything that is not one of ours. */
export function parseView(raw: unknown): View {
  const o = (raw && typeof raw === "object" ? raw : {}) as Record<string, unknown>;
  const sorts: Sort[] = ["value", "activity", "added"];
  const filters: Filter[] = ["positions", "up", "down", "norules", "reading"];
  return {
    query: "",
    sort: sorts.includes(o.sort as Sort) ? (o.sort as Sort) : DEFAULT_VIEW.sort,
    filters: Array.isArray(o.filters) ? filters.filter((f) => (o.filters as unknown[]).includes(f)) : [],
    hidden: Array.isArray(o.hidden) ? (o.hidden as unknown[]).filter((x): x is string => typeof x === "string") : [],
    showHidden: o.showHidden === true,
    order: Array.isArray(o.order) ? (o.order as unknown[]).filter((x): x is string => typeof x === "string") : [],
  };
}

/** How many of the wallets pass one filter, so the dialog can say what each would leave. */
export const filterCount = (watches: PublicWatch[], f: Filter): number => watches.filter(PASSES[f]).length;
