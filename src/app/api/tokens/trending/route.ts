import { NextResponse } from "next/server";
import { hashSecret } from "@/lib/hash.ts";
import { hitRateLimit } from "@/lib/rateLimit.ts";
import { callerIp } from "@/lib/server/auth.ts";
import { parseTrending, type TrendingToken } from "@/lib/tokens/trending.ts";

const TRENDING = "https://api.geckoterminal.com/api/v2/networks/solana/trending_pools?duration=1h&page=1";

/** The whole answer is kept for a minute for everyone, so many open pages cost the data source one request. */
let kept: { at: number; tokens: TrendingToken[] } | null = null;

async function load(): Promise<TrendingToken[]> {
  if (kept && Date.now() - kept.at < 60_000) return kept.tokens;
  const res = await fetch(TRENDING, { headers: { accept: "application/json;version=20230302" }, signal: AbortSignal.timeout(9_000) });
  if (!res.ok) throw new Error(`upstream answered ${res.status}`);
  const tokens = parseTrending(await res.json(), 6);
  kept = { at: Date.now(), tokens };
  return tokens;
}

/**
 * Tokens trending on Solana right now, for the card on the paper trading screen: name, price, market cap, 24 hour change and the prices behind it.
 *
 *   GET /api/tokens/trending   ->   { tokens: TrendingToken[] }
 *
 * 429 too many, 502 the data source is unavailable.
 */
export async function GET(request: Request) {
  const limit = await hitRateLimit(`trending:${hashSecret(callerIp(request)).slice(0, 16)}`, 60, 60);
  if (!limit.ok) return NextResponse.json({ error: "Too many requests. Try again in a moment." }, { status: 429, headers: { "retry-after": String(limit.resetSeconds) } });
  try {
    return NextResponse.json({ tokens: await load() }, { headers: { "cache-control": "no-store" } });
  } catch {
    return NextResponse.json({ error: "Trending tokens are unavailable right now." }, { status: 502 });
  }
}
