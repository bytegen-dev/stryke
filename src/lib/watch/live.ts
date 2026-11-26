import { fetchHistory, fetchSolBalance, fetchUsdcBalance } from "../chain/helius.ts";
import { getPriceLookup } from "../prices/live.ts";
import { fetchQuotes } from "../tokens/quotes.ts";
import type { CheckDeps } from "./check.ts";

/** How long what was read about a wallet is shared, in milliseconds. Inside this window every sync, from any account, gets the same balances, prices and history, and the same clock. */
export const SHARE_MS = 20_000;

type Memo = Map<string, { at: number; settled: boolean; value: Promise<unknown> }>;
const memo = (): Memo => {
  const g = globalThis as { __replayShared?: Memo };
  return (g.__replayShared ??= new Map());
};

/**
 * Asks `load` once per `SHARE_MS` for a key and hands every other asker, whoever they are, the same answer. This is what makes two accounts that watch the same wallet
 * see the same figures, and it means a second sync a moment later costs no calls at all. The window starts when the answer arrives (a slow read does not use it up), and
 * anyone who asks while it is still on its way gets that same answer. A failed or empty answer is not kept: the next asker tries again.
 */
function shared<T>(key: string, load: () => Promise<T>): Promise<T> {
  const m = memo();
  const hit = m.get(key);
  if (hit && (!hit.settled || Date.now() - hit.at < SHARE_MS)) return hit.value as Promise<T>;
  const value = load();
  const entry = { at: Date.now(), settled: false, value: value as Promise<unknown> };
  m.set(key, entry);
  value.then(
    (v) => {
      entry.at = Date.now();
      entry.settled = true;
      if (v === null && m.get(key) === entry) m.delete(key);
    },
    () => m.get(key) === entry && m.delete(key),
  );
  if (m.size > 500) for (const [k, v] of m) if (v.settled && Date.now() - v.at >= SHARE_MS) m.delete(k);
  return value;
}

/**
 * The live inputs for a check: the wallet's history from Helius, prices, and the clock.
 *
 *   HELIUS_API_KEY  required. Without it there is nothing to read the chain with, and this returns null.
 *
 * Everything read about a wallet is shared for `SHARE_MS`, and the clock only moves in steps of that size, so syncs inside one step (two tabs, two accounts watching the same
 * wallet, a retry) all see one set of numbers and a sync a moment after another is left alone as "just synced". The first check of a wallet may read back a long way; later
 * ones read only what is new. Prices stop being asked for once `budgetMs` has passed, so a slow price source cannot hold a check up.
 */
export function getCheckDeps(budgetMs = 45_000): CheckDeps | null {
  const apiKey = process.env.HELIUS_API_KEY;
  if (!apiKey) return null;
  const lookup = getPriceLookup();
  const deadline = Date.now() + budgetMs;
  return {
    history: (wallet, o) =>
      shared(`history|${wallet}|${o.untilSignature ?? ""}`, () => fetchHistory(wallet, { apiKey, untilSignature: o.untilSignature, maxPages: o.untilSignature ? 5 : 30, maxMs: o.untilSignature ? 10_000 : 20_000 })),
    prices: (mint, from, now) => (Date.now() > deadline ? Promise.resolve(null) : lookup(mint, from, now)),
    balance: (wallet) => shared(`sol|${wallet}`, () => fetchSolBalance(wallet, apiKey)),
    usdc: (wallet) => shared(`usdc|${wallet}`, () => fetchUsdcBalance(wallet, apiKey)),
    quotes: (mints) => shared(`quotes|${[...new Set(mints)].sort().join(",")}`, () => fetchQuotes(mints)),
    now: () => Math.floor(Date.now() / SHARE_MS) * (SHARE_MS / 1000),
  };
}
