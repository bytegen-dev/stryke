import { NextResponse } from "next/server";
import { hashSecret } from "@/lib/hash.ts";
import { hitRateLimit } from "@/lib/rateLimit.ts";
import { callerIp } from "@/lib/server/auth.ts";
import { poolCandles } from "@/lib/tokens/candles.ts";
import { changeOver, INTERVAL_SPEC, isInterval, isRange, parseOhlcv, RANGE_SPEC } from "@/lib/tokens/chart.ts";
import { cachedJson } from "@/lib/tokens/fetch.ts";
import { buildTokenInfo, type DexPair } from "@/lib/tokens/info.ts";
import { isMint } from "@/lib/tokens/search.ts";
import { chainOf, isChainId } from "@/lib/chain/chains.ts";

/**
 * A token's price history for a range (1D, 7D, 30D or 1Y) or a candle size (1m, 5m, 15m, 1h, 4h or 1d), as candles from its deepest pool. Solana unless `chain` names another.
 *
 *   GET /api/tokens/<mint>/chart?range=7D[&chain=base][&before=ms]   ->   { range, points: [{ x: ms, y: close, o, h, l }], change: percent | null }
 *
 * `before` asks for the candles that opened before that time (milliseconds), for dragging the chart back. 400 a bad address, chain or range, 404 no pool (or no history for that chain), 429 too many, 502 the data source is unavailable. An empty `points` means the pool has no candles for that range (a new token).
 */
export async function GET(request: Request, ctx: { params: Promise<{ mint: string }> }) {
  const { mint } = await ctx.params;
  const params = new URL(request.url).searchParams;
  const range = params.get("range") ?? "1D";
  const asked = params.get("chain") ?? "solana";
  if (!isChainId(asked) || !(isRange(range) || isInterval(range))) return NextResponse.json({ error: "That isn't a chain or a range we have." }, { status: 400 });
  const chain = chainOf(asked);
  if (asked === "solana" ? !isMint(mint) : !chain.isAddress(mint)) return NextResponse.json({ error: `That isn't a ${chain.label} token address.` }, { status: 400 });
  if (!chain.dexScreener || !chain.gecko) return NextResponse.json({ error: `The price history isn't available on ${chain.label} yet.` }, { status: 404 });
  const limit = await hitRateLimit(`token-chart:${hashSecret(callerIp(request)).slice(0, 16)}`, 60, 60);
  if (!limit.ok) return NextResponse.json({ error: "Too many requests. Try again in a moment." }, { status: 429, headers: { "retry-after": String(limit.resetSeconds) } });
  try {
    const d = await cachedJson<DexPair[] | { pairs?: DexPair[] | null }>(`https://api.dexscreener.com/tokens/v1/${chain.dexScreener}/${mint}`, 20_000);
    const pool = buildTokenInfo(Array.isArray(d) ? d : d.pairs, mint, chain.dexScreener)?.topPool;
    if (!pool) return NextResponse.json({ error: "No trading pool was found for this token." }, { status: 404 });
    const s = isRange(range) ? RANGE_SPEC[range] : INTERVAL_SPEC[range];
    const asked = Number(params.get("before"));
    const older = Number.isFinite(asked) && asked > 0 ? `&before_timestamp=${Math.floor(asked / 1000)}` : "";
    const path = `/networks/${chain.gecko}/pools/${encodeURIComponent(pool.address)}/ohlcv/${s.timeframe}?aggregate=${s.aggregate}&limit=${s.limit}&currency=usd${older}`;
    const points = parseOhlcv(await poolCandles(path, s.timeframe === "minute" ? 30_000 : 300_000));
    return NextResponse.json({ range, points, change: changeOver(points) }, { headers: { "cache-control": "no-store" } });
  } catch {
    return NextResponse.json({ error: "The price history is unavailable right now." }, { status: 502 });
  }
}
