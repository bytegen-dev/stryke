import { buildBriefs } from "../tokens/batch.ts";
import { cachedJson } from "../tokens/fetch.ts";
import { buildTokenInfo, type DexPair, type TokenInfo } from "../tokens/info.ts";
import { briefsFromAssets, fetchAssets } from "../tokens/metadata.ts";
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

/** What DexScreener knows of one token (price, market cap, liquidity, volume, moves, age), or null when it has no pool for it. Never throws. */
export async function tokenDetails(mint: string): Promise<TokenInfo | null> {
  if (!isMint(mint)) return null;
  try {
    const pairs = await cachedJson<DexPair[] | { pairs?: DexPair[] | null }>(`https://api.dexscreener.com/tokens/v1/solana/${mint}`, 20_000);
    return buildTokenInfo(Array.isArray(pairs) ? pairs : pairs.pairs, mint);
  } catch {
    return null;
  }
}
