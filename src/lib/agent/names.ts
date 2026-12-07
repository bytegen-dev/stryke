import { chainOf as chainOfId, isChainId } from "../chain/chains.ts";
import { buildBriefs } from "../tokens/batch.ts";
import { cachedJson } from "../tokens/fetch.ts";
import { buildTokenInfo, type DexPair, type TokenInfo } from "../tokens/info.ts";
import { briefsFromAssets, fetchAssets, type HeliusAsset } from "../tokens/metadata.ts";
import { buildProject, parseMintAccount, type TokenProject } from "../tokens/project.ts";
import { rpcEndpoint } from "../server/solanaRpcProxy.ts";
import { isMint } from "../tokens/search.ts";
import type { TokenName } from "./tools.ts";

/** Names and tickers for token addresses, the way the Trades screen gets them: DexScreener first, the token's own metadata (Helius) for ones with no pool. Never throws. */
export async function tokenNames(mints: string[]): Promise<Record<string, TokenName>> {
  const list = [...new Set(mints.filter(isMint))].slice(0, 30);
  if (list.length === 0) return {};
  try {
    const pairs = await cachedJson<DexPair[] | { pairs?: DexPair[] | null }>(`https://api.dexscreener.com/tokens/v1/solana/${list.join(",")}`, 20_000);
    const briefs = buildBriefs(Array.isArray(pairs) ? pairs : pairs.pairs, list);
    const apiKey = process.env.HELIUS_API_KEY;
    const missing = list.filter((m) => !briefs[m]);
    if (apiKey && missing.length > 0) Object.assign(briefs, briefsFromAssets(await fetchAssets(missing, apiKey)));
    return Object.fromEntries(Object.entries(briefs).map(([mint, b]) => [mint, { name: b.name, symbol: b.symbol }]));
  } catch {
    return {};
  }
}

/** What DexScreener knows of one token on a chain (Solana unless named): price, market cap, liquidity, volume, moves, age. Null when it has no pool for it. Never throws. */
export async function tokenDetails(mint: string, chain: string = "solana"): Promise<TokenInfo | null> {
  if (!isChainId(chain)) return null;
  const c = chainOfId(chain);
  if (!c.dexScreener || !(chain === "solana" ? isMint(mint) : c.isAddress(mint))) return null;
  try {
    const pairs = await cachedJson<DexPair[] | { pairs?: DexPair[] | null }>(`https://api.dexscreener.com/tokens/v1/${c.dexScreener}/${mint}`, 20_000);
    return buildTokenInfo(Array.isArray(pairs) ? pairs : pairs.pairs, mint, c.dexScreener);
  } catch {
    return null;
  }
}

const projectMemory = new Map<string, { at: number; value: TokenProject }>();

/** RugCheck's free public report for a token (no key), or null on any failure. It is public data about the token: nothing about the person is sent. */
export async function rugcheckReport(mint: string): Promise<unknown> {
  try {
    const res = await fetch(`https://api.rugcheck.xyz/v1/tokens/${mint}/report`, { signal: AbortSignal.timeout(6_000), cache: "no-store" });
    return res.ok ? await res.json() : null;
  } catch {
    return null;
  }
}

/** One call to the mainnet RPC, or null on any failure. */
async function rpc<T>(method: string, params: unknown[]): Promise<T | null> {
  try {
    const res = await fetch(rpcEndpoint("mainnet"), { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ jsonrpc: "2.0", id: 1, method, params }), signal: AbortSignal.timeout(6_000), cache: "no-store" });
    if (!res.ok) return null;
    return ((await res.json()) as { result?: T }).result ?? null;
  } catch {
    return null;
  }
}

/**
 * What is known of a token beyond its market, for the CoTrader to say what it is: its own metadata and links, who can still create or freeze it, its Token-2022 extensions and how
 * much of it the ten biggest accounts hold. Each part comes from a different source (the market data's links, Helius's copy of the metadata, the mint account itself, the largest
 * accounts) and one that fails leaves its part empty. Kept for a minute. Never throws.
 */
export async function tokenProject(mint: string, info: TokenInfo | null): Promise<TokenProject | null> {
  if (!isMint(mint)) return null;
  const hit = projectMemory.get(mint);
  if (hit && Date.now() - hit.at < 60_000) return hit.value;
  try {
    const key = process.env.HELIUS_API_KEY;
    const [assets, account, largest, rugcheck] = await Promise.all([
      key ? fetchAssets([mint], key).catch(() => null) : Promise.resolve(null),
      rpc<{ value?: { owner?: string; data?: [string, string] } | null }>("getAccountInfo", [mint, { encoding: "base64", commitment: "confirmed" }]),
      rpc<{ value?: { amount?: string }[] }>("getTokenLargestAccounts", [mint, { commitment: "confirmed" }]),
      rugcheckReport(mint),
    ]);
    const value = buildProject({
      links: info?.links ?? [],
      asset: (assets?.[0] ?? null) as HeliusAsset | null,
      account: parseMintAccount(account?.value?.data?.[0]),
      owner: account?.value?.owner ?? null,
      largest: largest?.value ?? null,
      rugcheck,
    });
    if (projectMemory.size > 200) projectMemory.clear();
    projectMemory.set(mint, { at: Date.now(), value });
    return value;
  } catch {
    return null;
  }
}
