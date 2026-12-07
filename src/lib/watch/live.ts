import { evmAdapter } from "../chain/alchemy.ts";
import { chainOf, type ChainId } from "../chain/chains.ts";
import type { ChainAdapter } from "../chain/adapter.ts";
import { solanaAdapter } from "../chain/solana.ts";
import { getPriceLookup } from "../prices/live.ts";
import { fetchQuotes } from "../tokens/quotes.ts";
import { balancesOf, topWallets } from "../server/holderWatch.ts";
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

/** The clock every check shares, in whole `SHARE_MS` steps, so syncs inside one step all see one set of numbers and a moment later is left alone as "just synced". */
export const sharedNow = (): number => Math.floor(Date.now() / SHARE_MS) * (SHARE_MS / 1000);

/** The adapter that reads one chain, or null when its key is not set. Helius reads Solana; Alchemy reads every EVM chain. */
function adapterFor(chainId: ChainId): ChainAdapter | null {
  const chain = chainOf(chainId);
  if (chain.kind === "solana") return process.env.HELIUS_API_KEY ? solanaAdapter(process.env.HELIUS_API_KEY) : null;
  // A chain Alchemy does not serve is read through its own public RPC, so it needs no key.
  if (!chain.alchemyNetwork) return chain.rpcUrl ? evmAdapter(chain, "") : null;
  return process.env.ALCHEMY_API_KEY ? evmAdapter(chain, process.env.ALCHEMY_API_KEY) : null;
}

/**
 * The live inputs for a check of a wallet on one chain: its history from that chain's reader, prices for that chain's tokens, and the clock.
 *
 *   HELIUS_API_KEY    required for Solana.
 *   ALCHEMY_API_KEY   required for the EVM chains (Ethereum, Base, BNB Chain, Robinhood Chain, Arbitrum).
 *
 * Null when the key for that chain is missing. Everything read about a wallet is shared for `SHARE_MS`, so syncs inside one step (two tabs, two accounts watching the
 * same wallet, a retry) all see one set of numbers. The first check of a wallet may read back a long way; later ones read only what is new. Prices stop being asked for
 * once `budgetMs` has passed, so a slow price source cannot hold a check up.
 */
export function getCheckDeps(chainId: ChainId, budgetMs = 45_000): CheckDeps | null {
  const chain = chainOf(chainId);
  const adapter = adapterFor(chainId);
  if (!adapter) return null;
  const lookup = getPriceLookup();
  const deadline = Date.now() + budgetMs;
  return {
    history: (wallet, o) => shared(`history|${chain.id}|${wallet}|${o.untilSignature ?? ""}`, () => adapter.history(wallet, o)),
    prices: (mint, from, now) => (Date.now() > deadline ? Promise.resolve(null) : lookup(chain, mint, from, now)),
    balance: (wallet) => shared(`native|${chain.id}|${wallet}`, () => adapter.nativeBalance(wallet)),
    stable: (wallet) => shared(`stable|${chain.id}|${wallet}`, () => adapter.stableBalance(wallet)),
    quotes: (mints) => shared(`quotes|${chain.id}|${[...new Set(mints)].sort().join(",")}`, () => fetchQuotes(chain, mints)),
    ...(chain.id === "solana" ? { holders: { top: (mint: string) => topWallets(mint), balances: (accounts: string[]) => balancesOf(accounts) } } : {}),
    now: sharedNow,
  };
}
