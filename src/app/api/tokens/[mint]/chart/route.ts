import { NextResponse } from "next/server";
import { hashSecret } from "@/lib/hash.ts";
import { hitRateLimit } from "@/lib/rateLimit.ts";
import { callerIp } from "@/lib/server/auth.ts";
import { changeOver, isRange, parseOhlcv, RANGE_SPEC } from "@/lib/tokens/chart.ts";
import { cachedJson } from "@/lib/tokens/fetch.ts";
import { buildTokenInfo, type DexPair } from "@/lib/tokens/info.ts";
import { isMint } from "@/lib/tokens/search.ts";

/**
 * A token's price history for a range (1D, 7D, 30D or 1Y), from its deepest pool.
 *
 *   GET /api/tokens/<mint>/chart?range=7D   ->   { range, points: [{ x: ms, y: usd }], change: percent | null }
 *
 * 400 a bad address or range, 404 no pool, 429 too many, 502 the data source is unavailable. An empty `points` means the pool has no candles for that range (a new token).
 */
export async function GET(request: Request, ctx: { params: Promise<{ mint: string }> }) {
  const { mint } = await ctx.params;
  const range = new URL(request.url).searchParams.get("range") ?? "1D";
  if (!isMint(mint) || !isRange(range)) return NextResponse.json({ error: "That isn't a Solana token address, or a range we have." }, { status: 400 });
  const limit = await hitRateLimit(`token-chart:${hashSecret(callerIp(request)).slice(0, 16)}`, 60, 60);
  if (!limit.ok) return NextResponse.json({ error: "Too many requests. Try again in a moment." }, { status: 429, headers: { "retry-after": String(limit.resetSeconds) } });
  try {
    const d = await cachedJson<{ pairs?: DexPair[] | null }>(`https://api.dexscreener.com/latest/dex/tokens/${mint}`, 20_000);
    const pool = buildTokenInfo(d.pairs, mint)?.topPool;
    if (!pool) return NextResponse.json({ error: "No trading pool was found for this token." }, { status: 404 });
    const s = RANGE_SPEC[range];
    const url = `https://api.geckoterminal.com/api/v2/networks/solana/pools/${encodeURIComponent(pool.address)}/ohlcv/${s.timeframe}?aggregate=${s.aggregate}&limit=${s.limit}&currency=usd`;
    const points = parseOhlcv(await cachedJson(url, range === "1D" ? 60_000 : 300_000));
    return NextResponse.json({ range, points, change: changeOver(points) }, { headers: { "cache-control": "no-store" } });
  } catch {
    return NextResponse.json({ error: "The price history is unavailable right now." }, { status: 502 });
  }
}
