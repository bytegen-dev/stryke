import type { PerpMarket } from "../perps/markets.ts";
import { settle } from "../perps/paper.ts";
import { demoPerpsAccount } from "./perps.ts";
import type { PaperAccountView } from "./positions.ts";

/** Funding is brought up to date at least this often, in seconds, even when nothing else is due. */
export const FUNDING_EVERY_S = 3_600;

/**
 * Which of an account's positions need settling now, from the markets' prices: one past liquidation, its stop or a take profit (worked out with the same rules the program
 * uses, src/lib/perps/paper.ts), or whose funding was last counted over an hour ago. Pure, so the server's keeper and the page that is open on the account agree on it.
 */
export function dueMarkets(view: PaperAccountView, markets: Map<string, PerpMarket>, now: number): string[] {
  const acc = demoPerpsAccount(view, []);
  const due: string[] = [];
  for (const p of acc.positions) {
    const m = markets.get(p.market);
    if (!m) continue;
    const one = { ...acc, positions: [p] };
    const triggered = settle(one, markets, now).events.length > 0;
    if (triggered || now - p.fundingAt >= FUNDING_EVERY_S) due.push(p.market);
  }
  return due;
}
