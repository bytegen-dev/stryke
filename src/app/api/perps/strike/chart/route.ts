import { NextResponse } from "next/server";
import { CANDLE_SPEC } from "@/lib/perps/chart.ts";
import { hitRateLimit } from "@/lib/rateLimit.ts";
import { accountFor } from "@/lib/server/auth.ts";
import { netOf, strikeBase } from "@/lib/server/strike.ts";
import { changeOver, isInterval, isRange, type Candle } from "@/lib/tokens/chart.ts";

const SYMBOL = /^[A-Z0-9]{1,16}-USD$/;

/**
 * A Strike market's price history for a range (1D, 7D, 30D or 1Y) or a candle size (1m to 1d), from Strike's own candles.
 *
 *   GET /api/perps/strike/chart?symbol=BTC-USD&range=7D[&before=ms][&net=testnet]   ->   { range, points: [{ x: ms, y: close, o, h, l }], change }
 *
 * 400 a bad market or range, 401 not signed in, 429 too many, 502 Strike can't be read.
 */
export async function GET(request: Request) {
  const me = await accountFor(request);
  if (!me) return NextResponse.json({ error: "Sign in first." }, { status: 401 });
  const q = new URL(request.url).searchParams;
  const symbol = q.get("symbol") ?? "";
  const range = q.get("range") ?? "1D";
  if (!SYMBOL.test(symbol) || !(isRange(range) || isInterval(range))) return NextResponse.json({ error: "That isn't a market or range we have." }, { status: 400 });
  const limit = await hitRateLimit(`strike-chart:${me.id}`, 90, 60);
  if (!limit.ok) return NextResponse.json({ error: "Too many requests. Try again in a moment." }, { status: 429 });
  const asked = Number(q.get("before"));
  const end = Number.isFinite(asked) && asked > 0 ? asked - 1 : Date.now();
  const s = CANDLE_SPEC[range];
  try {
    const res = await fetch(`${strikeBase(netOf(q.get("net")))}/price/v2/klines?symbol=${symbol}&interval=${s.interval}&startTime=${end - s.span}&endTime=${end}&limit=1500`, { signal: AbortSignal.timeout(10_000), cache: "no-store" });
    if (!res.ok) throw new Error(String(res.status));
    const rows = (await res.json()) as unknown;
    const points: Candle[] = [];
    for (const r of Array.isArray(rows) ? rows : []) {
      const [t, o, h, l, c, , , quote] = r as [number, string, string, string, string, string, number, string];
      const close = Number(c);
      if (typeof t !== "number" || !Number.isFinite(close) || close <= 0) continue;
      const open = Number(o) > 0 ? Number(o) : close;
      points.push({ x: t, y: close, o: open, h: Math.max(Number(h) || close, open, close), l: Math.min(Number(l) || close, open, close), ...(Number(quote) >= 0 ? { v: Number(quote) } : {}) });
    }
    points.sort((a, b) => a.x - b.x);
    return NextResponse.json({ range, points, change: changeOver(points) }, { headers: { "cache-control": "no-store" } });
  } catch {
    return NextResponse.json({ error: "The price history is unavailable right now." }, { status: 502 });
  }
}
