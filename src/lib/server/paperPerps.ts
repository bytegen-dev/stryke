import { byName, getMarkets, type PerpMarket } from "../perps/markets.ts";
import { closePosition, newAccount, openPosition, setExits, settle, viewAccount, type AccountView, type OpenOrder, type PaperPerpsAccount, type PerpEvent, type Result, type Trim } from "../perps/paper.ts";
import { getStores } from "./stores.ts";

/** What a person can ask of their paper perps account. */
export type PerpAction =
  | ({ action: "open" } & OpenOrder)
  | { action: "close"; id: string; fraction: number }
  | { action: "exits"; id: string; stopPx?: number | null; trims?: Trim[] | null }
  | { action: "reset" };

const nowSeconds = () => Math.floor(Date.now() / 1000);

/** Reads what the page sent as an action, or null when it is not one. Numbers are checked again by the engine. */
export function parseAction(body: unknown): PerpAction | null {
  const b = body as Record<string, unknown> | null;
  if (!b || typeof b !== "object") return null;
  const id = typeof b.id === "string" && b.id.length <= 40 ? b.id : null;
  const trims = Array.isArray(b.trims) ? (b.trims as Trim[]) : b.trims === null ? null : undefined;
  const stopPx = typeof b.stopPx === "number" ? b.stopPx : b.stopPx === null ? null : undefined;
  switch (b.action) {
    case "open":
      if (typeof b.market !== "string" || (b.side !== "long" && b.side !== "short") || typeof b.margin !== "number" || typeof b.leverage !== "number") return null;
      return { action: "open", market: b.market, side: b.side, margin: b.margin, leverage: b.leverage, stopPx, trims };
    case "close":
      return id && typeof b.fraction === "number" ? { action: "close", id, fraction: b.fraction } : null;
    case "exits":
      return id ? { action: "exits", id, stopPx, trims } : null;
    case "reset":
      return { action: "reset" };
    default:
      return null;
  }
}

/** The change an action makes to an account that has just been settled: the new account, or why it cannot be done. */
export function applyAction(acc: PaperPerpsAccount, a: PerpAction, markets: Map<string, PerpMarket>, now: number): Result<PaperPerpsAccount> {
  switch (a.action) {
    case "open": {
      const r = openPosition(acc, a, markets.get(a.market), now);
      return r.ok ? { ok: true, value: r.value.account } : r;
    }
    case "close": {
      const p = acc.positions.find((x) => x.id === a.id);
      return closePosition(acc, a.id, a.fraction, p ? markets.get(p.market) : undefined, now);
    }
    case "exits":
      return setExits(acc, a.id, a);
    case "reset":
      return { ok: true, value: newAccount(now) };
  }
}

/**
 * The account brought up to now and, when an action is given, with it applied, as one stored change. Settling first means an order never lands on a position that should
 * already have been stopped or liquidated.
 */
export async function runPaperPerps(accountId: string, action?: PerpAction): Promise<{ ok: true; view: AccountView; events: PerpEvent[] } | { ok: false; error: string; view: AccountView }> {
  const markets = byName(await getMarkets());
  const now = nowSeconds();
  const { account, result } = await getStores().paperPerps.update(accountId, now, (acc) => {
    const settled = settle(acc, markets, now);
    if (!action) return settled.account.positions.length || settled.events.length ? { account: settled.account, result: { events: settled.events, error: null as string | null } } : null;
    const applied = applyAction(settled.account, action, markets, now);
    // A refused action still keeps what settling did.
    return applied.ok ? { account: applied.value, result: { events: settled.events, error: null } } : { account: settled.account, result: { events: settled.events, error: applied.error } };
  });
  const view = viewAccount(account, markets);
  if (result?.error) return { ok: false, error: result.error, view };
  return { ok: true, view, events: result?.events ?? [] };
}

/** Settles the accounts with open positions, the ones settled longest ago first, so stops and liquidations happen with the app closed. Stops after `budgetMs`. */
export async function settleOpenPaperPerps(budgetMs: number, limit = 200): Promise<{ settled: number; events: number }> {
  const started = Date.now();
  const ids = await getStores().paperPerps.withOpenPositions(limit);
  let settled = 0;
  let events = 0;
  for (const id of ids) {
    if (Date.now() - started > budgetMs) break;
    const r = await runPaperPerps(id);
    settled++;
    if (r.ok) events += r.events.length;
  }
  return { settled, events };
}
