import type { ChainAdapter } from "./adapter.ts";
import type { Chain } from "./chains.ts";
import { MIN_NATIVE_MOVE, MIN_USD_MOVE } from "./trades.ts";
import type { Dropped, ReadHistory, Receive, Trade } from "./types.ts";

/**
 * Reads an EVM wallet through Alchemy, for every EVM chain the app knows (Ethereum, Base, BNB Chain, Arbitrum, Robinhood Chain). Alchemy answers the same shape on all of
 * them, so one adapter serves them all and the chain only picks the host and the stablecoins.
 *
 * A swap is reconstructed the same way as on Solana: from what actually moved in the wallet, not from any provider's summary. All the transfers of a transaction are
 * gathered (native in and out, and each ERC-20 token in and out), and a transaction is read as: one token moved, and either the chain's own coin moved the other way, or a
 * stablecoin did. Anything else is not a trade (a plain transfer of the coin, an airdrop, a multi-token route) and is left out.
 *
 * Known gaps, kept on purpose: gas fees are not in Alchemy's transfer list, so a trade's native amount is the value moved and not the value plus the fee (a hair optimistic);
 * and a token swap routed entirely through an internal contract with no native leg is out of scope, as on Solana.
 */

/** Alchemy's largest page (0x64 transfers). */
const PAGE_SIZE = 100;
/** How far back the first scan of a wallet reaches, and how many pages a later (newer-only) one reads. */
const MAX_PAGES_FIRST = 30;
const MAX_PAGES_MORE = 5;
const TIMEOUT_MS = 12_000;

interface AlchemyTransfer {
  hash?: string | null;
  from?: string | null;
  to?: string | null;
  value?: number | null;
  asset?: string | null;
  category?: string | null;
  rawContract?: { address?: string | null } | null;
  metadata?: { blockTimestamp?: string | null } | null;
}

const timeOf = (t: AlchemyTransfer): number => {
  const s = t.metadata?.blockTimestamp;
  const ms = s ? Date.parse(s) : NaN;
  return Number.isFinite(ms) ? Math.floor(ms / 1000) : 0;
};

async function rpc<T>(chain: Chain, apiKey: string, method: string, params: unknown[], timeoutMs: number): Promise<T> {
  const res = await fetch(`https://${chain.alchemyNetwork}.g.alchemy.com/v2/${encodeURIComponent(apiKey)}`, {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify({ jsonrpc: "2.0", id: 1, method, params }),
    signal: AbortSignal.timeout(timeoutMs),
  });
  if (!res.ok) throw new Error(`Alchemy answered ${res.status}`);
  const j = (await res.json()) as { result?: T; error?: { message?: string } };
  if (j.error) throw new Error(j.error.message ?? "Alchemy refused the request");
  return j.result as T;
}

/**
 * Every transfer that touched the wallet on one side (sent, or received), newest first, read a page at a time until `until` (the newest transaction already seen) is
 * reached or the page or time budget runs out. `untilTime` is that transaction's time, so only what is newer can be kept.
 */
async function readTransfers(chain: Chain, apiKey: string, wallet: string, direction: "from" | "to", until: string | undefined, budgetMs: number): Promise<AlchemyTransfer[]> {
  const out: AlchemyTransfer[] = [];
  const deadline = Date.now() + budgetMs;
  const maxPages = until ? MAX_PAGES_MORE : MAX_PAGES_FIRST;
  let pageKey: string | undefined;
  for (let pages = 0; pages < maxPages && Date.now() < deadline; pages++) {
    const params: Record<string, unknown> = {
      fromBlock: "0x0",
      toBlock: "latest",
      category: ["external", "internal", "erc20"],
      withMetadata: true,
      excludeZeroValue: true,
      maxCount: `0x${PAGE_SIZE.toString(16)}`,
      order: "desc",
      ...(direction === "from" ? { fromAddress: wallet } : { toAddress: wallet }),
      ...(pageKey ? { pageKey } : {}),
    };
    let page: { transfers?: AlchemyTransfer[]; pageKey?: string };
    try {
      page = await rpc(chain, apiKey, "alchemy_getAssetTransfers", [params], TIMEOUT_MS);
    } catch (e) {
      // If something was already read, keep it; a failure on the very first page is a real failure (the check will be tried again).
      if (out.length > 0) break;
      throw e;
    }
    const list = page.transfers ?? [];
    let stopped = false;
    for (const t of list) {
      if (until && t.hash === until) {
        stopped = true;
        break;
      }
      out.push(t);
    }
    pageKey = page.pageKey;
    if (stopped || !pageKey || list.length === 0) break;
  }
  return out;
}

interface Group {
  hash: string;
  time: number;
  /** Native coin moved in (positive) or out (negative) of the wallet. */
  native: number;
  nativeMoved: boolean;
  /** Each token's amount moved in (positive) or out (negative), by lower-case address. */
  tokens: Map<string, number>;
}

/** One transaction's transfers, gathered by hash: how much of the chain's coin and of each token the wallet gained or lost. */
function group(wallet: string, transfers: AlchemyTransfer[]): Map<string, Group> {
  const w = wallet.toLowerCase();
  const groups = new Map<string, Group>();
  const seen = new Set<string>();
  for (const t of transfers) {
    const hash = t.hash;
    if (!hash) continue;
    // The same transfer can come back on both sides (a self-send) or twice across pages; it is kept once.
    const key = `${hash}|${t.category}|${(t.from ?? "").toLowerCase()}|${(t.to ?? "").toLowerCase()}|${(t.rawContract?.address ?? "").toLowerCase()}|${t.value}`;
    if (seen.has(key)) continue;
    seen.add(key);
    const g = groups.get(hash) ?? { hash, time: timeOf(t), native: 0, nativeMoved: false, tokens: new Map<string, number>() };
    const time = timeOf(t);
    if (time && (!g.time || time < g.time)) g.time = time;
    const value = typeof t.value === "number" ? t.value : 0;
    if (t.category === "external" || t.category === "internal") {
      if ((t.to ?? "").toLowerCase() === w) { g.native += value; g.nativeMoved = true; }
      if ((t.from ?? "").toLowerCase() === w) { g.native -= value; g.nativeMoved = true; }
    } else if (t.category === "erc20") {
      const addr = (t.rawContract?.address ?? "").toLowerCase();
      if (!addr) continue;
      const delta = (t.to ?? "").toLowerCase() === w ? value : (t.from ?? "").toLowerCase() === w ? -value : 0;
      if (delta !== 0) g.tokens.set(addr, (g.tokens.get(addr) ?? 0) + delta);
    }
    groups.set(hash, g);
  }
  return groups;
}

/** Turns the gathered transactions into trades and transfers in. */
function build(wallet: string, chain: Chain, transfers: AlchemyTransfer[], untilTime: number | null): ReadHistory {
  const stableByAddress = new Map(chain.stables.map((s) => [s.address.toLowerCase(), s]));
  const dropped: Dropped = { noTokenMove: 0, multiToken: 0, noSolLeg: 0 };
  const trades: Trade[] = [];
  const receives: Receive[] = [];
  let count = 0;
  let newest: Group | null = null;

  for (const g of group(wallet, transfers).values()) {
    if (untilTime !== null && g.time <= untilTime) continue; // older than what was already seen
    count++;
    if (!newest || g.time > newest.time) newest = g;

    // Stablecoins are the money, not the coin: what moved of them is the dollar side of a swap.
    let usd = 0;
    for (const [addr, delta] of g.tokens) if (stableByAddress.has(addr)) usd += delta;
    const moved = [...g.tokens].filter(([addr, delta]) => !stableByAddress.has(addr) && Math.abs(delta) > 1e-12);

    if (moved.length === 0) { dropped.noTokenMove++; continue; }
    if (moved.length > 1) { dropped.multiToken++; continue; }
    const [mint, delta] = moved[0];
    const base = { mint, tokens: Math.abs(delta), time: g.time, signature: g.hash };
    // A stablecoin leg wins over a native leg: the native that moved in the same transaction is almost always just the gas fee, so if both are present the trade was paid
    // in the stablecoin and the native move must not be mistaken for the price. The native amount for a stablecoin trade is worked out later from the native coin's price.
    if (delta > 0 && usd < -MIN_USD_MOVE) trades.push({ ...base, side: "buy", amount: 0, usd: -usd });
    else if (delta < 0 && usd > MIN_USD_MOVE) trades.push({ ...base, side: "sell", amount: 0, usd });
    else if (delta > 0 && g.native < -MIN_NATIVE_MOVE) trades.push({ ...base, side: "buy", amount: -g.native });
    else if (delta < 0 && g.native > MIN_NATIVE_MOVE) trades.push({ ...base, side: "sell", amount: g.native });
    else if (delta > 0) receives.push({ mint, tokens: delta, time: g.time, signature: g.hash });
    else dropped.noSolLeg++;
  }

  trades.sort((a, b) => a.time - b.time);
  receives.sort((a, b) => a.time - b.time);
  return { trades, receives, dropped, newestSig: newest?.hash ?? null, count };
}

export function evmAdapter(chain: Chain, apiKey: string): ChainAdapter {
  return {
    async history(wallet, o) {
      const budget = o.untilSignature ? 10_000 : 20_000;
      const [sent, received] = await Promise.all([
        readTransfers(chain, apiKey, wallet, "from", o.untilSignature, budget),
        readTransfers(chain, apiKey, wallet, "to", o.untilSignature, budget),
      ]);
      return build(wallet, chain, [...sent, ...received], null);
    },
    async nativeBalance(wallet) {
      try {
        const hex = await rpc<string>(chain, apiKey, "eth_getBalance", [wallet, "latest"], 8_000);
        return Number(BigInt(hex)) / 1e18;
      } catch {
        return null;
      }
    },
    async stableBalance(wallet) {
      if (chain.stables.length === 0) return null;
      try {
        const res = await rpc<{ tokenBalances?: { contractAddress?: string; tokenBalance?: string | null }[] }>(chain, apiKey, "alchemy_getTokenBalances", [wallet, chain.stables.map((s) => s.address)], 8_000);
        const byAddress = new Map(chain.stables.map((s) => [s.address.toLowerCase(), s]));
        let sum = 0;
        for (const b of res?.tokenBalances ?? []) {
          const token = byAddress.get((b.contractAddress ?? "").toLowerCase());
          if (!token || !b.tokenBalance || /^0x0*$/.test(b.tokenBalance)) continue;
          sum += Number(BigInt(b.tokenBalance)) / 10 ** token.decimals;
        }
        return sum;
      } catch {
        return null;
      }
    },
  };
}
