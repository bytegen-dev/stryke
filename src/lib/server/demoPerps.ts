import { readPaperAccount, paperAccountAddress } from "../paper/account.ts";
import { closedPerps, fetchPaperHistory } from "../paper/history.ts";
import { demoPerpsAccount, symbolOf } from "../paper/perps.ts";
import { unopenedAccount } from "../paper/positions.ts";
import { viewAccount, type AccountView } from "../perps/paper.ts";
import type { PerpMarket } from "../perps/markets.ts";
import { rpcEndpoint } from "./solanaRpcProxy.ts";

/**
 * The perps of a wallet's demo account as the CoTrader reads them, from the test network now: the open positions priced at `markets`, and the trades closed since the last
 * reset. A wallet with no demo account yet reads as one with the starting balance and nothing open.
 */
export async function demoPerpsView(wallet: string, markets: Map<string, PerpMarket>): Promise<AccountView> {
  const url = rpcEndpoint("devnet");
  const view = (await readPaperAccount(wallet, url)) ?? unopenedAccount(wallet);
  const history = await fetchPaperHistory(await paperAccountAddress(wallet), wallet, 50, url).catch(() => null);
  const resetAt = history?.resets.length ? Math.max(...history.resets) : -1;
  const closes = closedPerps((history?.closes ?? []).filter((c) => c.order > resetAt), (m) => symbolOf(m, markets));
  const acc = viewAccount(demoPerpsAccount(view, closes, markets), markets);
  const totalPnl = closes.reduce((s, c) => s + c.pnl, 0) + acc.positions.reduce((s, p) => s + p.margin - p.marginIn + (p.unrealizedPnl ?? 0), 0);
  return { ...acc, totalPnl };
}
