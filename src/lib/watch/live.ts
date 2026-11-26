import { fetchHistory, fetchSolBalance, fetchUsdcBalance } from "../chain/helius.ts";
import { getPriceLookup } from "../prices/live.ts";
import type { CheckDeps } from "./check.ts";

/**
 * The live inputs for a check: the wallet's history from Helius, prices from the shared lookup, and the real clock.
 *
 *   HELIUS_API_KEY  required. Without it there is nothing to read the chain with, and this returns null.
 *
 * The first check of a wallet may read back a long way (it has to learn what is held and what it cost); later checks read only what is new and stop early. The
 * prices stop being asked for once `budgetMs` has passed, so a slow price source cannot hold a check up: what was not priced shows without a value and is priced on the
 * next check.
 */
export function getCheckDeps(budgetMs = 45_000): CheckDeps | null {
  const apiKey = process.env.HELIUS_API_KEY;
  if (!apiKey) return null;
  const lookup = getPriceLookup();
  const deadline = Date.now() + budgetMs;
  return {
    history: (wallet, o) => fetchHistory(wallet, { apiKey, untilSignature: o.untilSignature, maxPages: o.untilSignature ? 5 : 30, maxMs: o.untilSignature ? 10_000 : 20_000 }),
    prices: (mint, from, now) => (Date.now() > deadline ? Promise.resolve(null) : lookup(mint, from, now)),
    balance: (wallet) => fetchSolBalance(wallet, apiKey),
    usdc: (wallet) => fetchUsdcBalance(wallet, apiKey),
    now: () => Math.floor(Date.now() / 1000),
  };
}
