import { NextResponse } from "next/server";
import { hashSecret } from "@/lib/hash.ts";
import { hitRateLimit } from "@/lib/rateLimit.ts";
import { callerIp } from "@/lib/server/auth.ts";
import { cachedJson } from "@/lib/tokens/fetch.ts";
import { parseSearch, type DexSearchPair } from "@/lib/tokens/search.ts";

/**
 * Searches Solana tokens by name, ticker or mint address.
 *
 *   GET ?q=bonk   ->   { hits: [{ mint, name, symbol, logo, priceUsd, marketCap, liquidityUsd, volume24h }] }
 *
 * 400 a search that is too long, 429 too many searches, 502 the data source is unavailable. Tokens in pools under $500 are left out unless their address is typed in full.
 */
export async function GET(request: Request) {
  const q = (new URL(request.url).searchParams.get("q") ?? "").trim();
  if (q.length < 2) return NextResponse.json({ hits: [] });
  if (q.length > 100) return NextResponse.json({ error: "That search is too long." }, { status: 400 });
  const limit = await hitRateLimit(`token-search:${hashSecret(callerIp(request)).slice(0, 16)}`, 60, 60);
  if (!limit.ok) return NextResponse.json({ error: "Too many searches. Try again in a moment." }, { status: 429, headers: { "retry-after": String(limit.resetSeconds) } });
  try {
    const d = await cachedJson<{ pairs?: DexSearchPair[] | null }>(`https://api.dexscreener.com/latest/dex/search?q=${encodeURIComponent(q)}`, 60_000);
    return NextResponse.json({ hits: parseSearch(d.pairs, q) }, { headers: { "cache-control": "no-store" } });
  } catch {
    return NextResponse.json({ error: "Token search is unavailable right now." }, { status: 502 });
  }
}
