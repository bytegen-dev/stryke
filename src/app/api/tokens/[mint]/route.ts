import { NextResponse } from "next/server";
import { hashSecret } from "@/lib/hash.ts";
import { hitRateLimit } from "@/lib/rateLimit.ts";
import { callerIp } from "@/lib/server/auth.ts";
import { cachedJson } from "@/lib/tokens/fetch.ts";
import { buildTokenInfo, type DexPair } from "@/lib/tokens/info.ts";
import { isMint } from "@/lib/tokens/search.ts";

/**
 * A Solana token's details: name, price, changes, market cap, liquidity, volume, links and its deepest pool.
 *
 *   GET /api/tokens/<mint>   ->   { info: TokenInfo }
 *
 * 400 not a Solana address, 404 no pool found for it, 429 too many, 502 the data source is unavailable.
 */
export async function GET(request: Request, ctx: { params: Promise<{ mint: string }> }) {
  const { mint } = await ctx.params;
  if (!isMint(mint)) return NextResponse.json({ error: "That isn't a Solana token address." }, { status: 400 });
  const limit = await hitRateLimit(`token-info:${hashSecret(callerIp(request)).slice(0, 16)}`, 90, 60);
  if (!limit.ok) return NextResponse.json({ error: "Too many requests. Try again in a moment." }, { status: 429, headers: { "retry-after": String(limit.resetSeconds) } });
  try {
    const d = await cachedJson<{ pairs?: DexPair[] | null }>(`https://api.dexscreener.com/latest/dex/tokens/${mint}`, 20_000);
    const info = buildTokenInfo(d.pairs, mint);
    if (!info) return NextResponse.json({ error: "No trading pool was found for this token." }, { status: 404 });
    return NextResponse.json({ info }, { headers: { "cache-control": "no-store" } });
  } catch {
    return NextResponse.json({ error: "Token details are unavailable right now." }, { status: 502 });
  }
}
