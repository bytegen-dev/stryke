import { byName, getMarkets, type PerpMarket } from "../perps/markets.ts";
import { closePosition, newAccount, openPosition, setExits, settle, viewAccount, type AccountView, type PaperPerpsAccount, type PerpEvent, type Result } from "../perps/paper.ts";
import { getStores } from "./stores.ts";

export { parseAction, type PerpAction } from "../perps/signed.ts";
import { KEEP_NONCES, type PerpAction } from "../perps/signed.ts";

const nowSeconds = () => Math.floor(Date.now() / 1000);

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
export async function runPaperPerps(accountId: string, action?: PerpAction, nonce?: string): Promise<{ ok: true; view: AccountView; events: PerpEvent[] } | { ok: false; error: string; view: AccountView }> {
  const markets = byName(await getMarkets());
  const now = nowSeconds();
  const { account, result } = await getStores().paperPerps.update(accountId, now, (acc) => {
    // The nonces of the signed actions already done are kept with the account, whatever the action makes of it, so the same signature cannot be used twice.
    const keep = (next: PaperPerpsAccount, add?: string): PaperPerpsAccount => {
      const signed = add ? [add, ...(acc.signed ?? [])].slice(0, KEEP_NONCES) : acc.signed;
      return signed?.length ? { ...next, signed } : next;
    };
    const settled = settle(acc, markets, now);
    if (!action) return settled.account.positions.length || settled.events.length ? { account: keep(settled.account), result: { events: settled.events, error: null as string | null } } : null;
    if (nonce && acc.signed?.includes(nonce)) return { account: keep(settled.account), result: { events: settled.events, error: "That order was already placed." } };
    const applied = applyAction(settled.account, action, markets, now);
    // A refused action still keeps what settling did.
    return applied.ok ? { account: keep(applied.value, nonce), result: { events: settled.events, error: null } } : { account: keep(settled.account), result: { events: settled.events, error: applied.error } };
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
