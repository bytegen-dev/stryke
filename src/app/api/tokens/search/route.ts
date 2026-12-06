import { NextResponse } from "next/server";
import { CHAINS, isChainId, type ChainId } from "@/lib/chain/chains.ts";
import { isDemoChain } from "@/lib/paper/book.ts";
import { hashSecret } from "@/lib/hash.ts";
import { hitRateLimit } from "@/lib/rateLimit.ts";
import { callerIp } from "@/lib/server/auth.ts";
import { cachedJson } from "@/lib/tokens/fetch.ts";
import { parseSearch, type DexSearchPair } from "@/lib/tokens/search.ts";

/**
 * Searches tokens by name, ticker or address: Solana's, or with `chain` another's (`chain=base`) or every chain the demo trades (`chain=all`).
 *
 *   GET ?q=bonk   ->   { hits: [{ mint, chain, name, symbol, logo, priceUsd, marketCap, liquidityUsd, volume24h }] }
 *
 * 400 a search that is too long, 429 too many searches, 502 the data source is unavailable. Tokens in pools under $500 are left out unless their address is typed in full.
 */
export async function GET(request: Request) {
  const params = new URL(request.url).searchParams;
  const q = (params.get("q") ?? "").trim();
  const asked = params.get("chain") ?? "solana";
  const chains: ChainId[] | null = asked === "all" ? (Object.keys(CHAINS) as ChainId[]).filter(isDemoChain) : isChainId(asked) ? [asked] : null;
  if (!chains) return NextResponse.json({ error: "That chain isn't supported." }, { status: 400 });
  if (q.length < 2) return NextResponse.json({ hits: [] });
  if (q.length > 100) return NextResponse.json({ error: "That search is too long." }, { status: 400 });
  const limit = await hitRateLimit(`token-search:${hashSecret(callerIp(request)).slice(0, 16)}`, 60, 60);
  if (!limit.ok) return NextResponse.json({ error: "Too many searches. Try again in a moment." }, { status: 429, headers: { "retry-after": String(limit.resetSeconds) } });
  try {
    const d = await cachedJson<{ pairs?: DexSearchPair[] | null }>(`https://api.dexscreener.com/latest/dex/search?q=${encodeURIComponent(q)}`, 60_000);
    return NextResponse.json({ hits: parseSearch(d.pairs, q, chains) }, { headers: { "cache-control": "no-store" } });
  } catch {
    return NextResponse.json({ error: "Token search is unavailable right now." }, { status: 502 });
  }
}
