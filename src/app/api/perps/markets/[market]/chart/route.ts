import { NextResponse } from "next/server";
import { hashSecret } from "@/lib/hash.ts";
import { getCandles } from "@/lib/perps/chart.ts";
import { getMarkets } from "@/lib/perps/markets.ts";
import { hitRateLimit } from "@/lib/rateLimit.ts";
import { callerIp } from "@/lib/server/auth.ts";
import { changeOver, isInterval, isRange } from "@/lib/tokens/chart.ts";

/**
 * A perps market's price history for a range (1D, 7D, 30D or 1Y) or a candle size (1m to 1d), from Hyperliquid's candles. The market is its name, such as BTC or xyz:TSLA.
 *
 *   GET /api/perps/markets/<market>/chart?range=7D[&before=ms]   ->   { range, points: [{ x: ms, y: close, o, h, l }], change: percent | null }
 *
 * `before` asks for the candles that opened before that time (milliseconds), for dragging the chart back. 400 a bad range, 404 no such market, 429 too many, 502 Hyperliquid is unavailable.
 */
export async function GET(request: Request, ctx: { params: Promise<{ market: string }> }) {
  const { market: raw } = await ctx.params;
  const market = decodeURIComponent(raw);
  const range = new URL(request.url).searchParams.get("range") ?? "1D";
  if (!(isRange(range) || isInterval(range))) return NextResponse.json({ error: "That isn't a range we have." }, { status: 400 });
  const limit = await hitRateLimit(`perp-chart:${hashSecret(callerIp(request)).slice(0, 16)}`, 60, 60);
  if (!limit.ok) return NextResponse.json({ error: "Too many requests. Try again in a moment." }, { status: 429, headers: { "retry-after": String(limit.resetSeconds) } });
  try {
    if (!(await getMarkets()).some((m) => m.name === market)) return NextResponse.json({ error: "There is no such market." }, { status: 404 });
    const asked = Number(new URL(request.url).searchParams.get("before"));
    const points = await getCandles(market, range, Date.now(), fetch, Number.isFinite(asked) && asked > 0 ? asked : undefined);
    return NextResponse.json({ range, points, change: changeOver(points) }, { headers: { "cache-control": "no-store" } });
  } catch {
    return NextResponse.json({ error: "The price history is unavailable right now." }, { status: 502 });
  }
}
