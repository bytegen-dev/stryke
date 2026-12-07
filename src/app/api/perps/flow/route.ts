import { NextResponse } from "next/server";
import { hashSecret } from "@/lib/hash.ts";
import { hitRateLimit } from "@/lib/rateLimit.ts";
import { callerIp } from "@/lib/server/auth.ts";
import { marketFlow } from "@/lib/server/tradeFlow.ts";

export const maxDuration = 30;

/** GET ?market=BTC: the share of the market's volume that was bought over up to the last 30 minutes, and how many minutes that covers: { buyShare, minutes } (null until a trade has been seen). 400 no market, 429 too many. */
export async function GET(request: Request) {
  const market = new URL(request.url).searchParams.get("market") ?? "";
  if (!/^[A-Za-z0-9:._-]{1,32}$/.test(market)) return NextResponse.json({ error: "Pick a market." }, { status: 400 });
  const limit = await hitRateLimit(`perps-flow:${hashSecret(callerIp(request)).slice(0, 16)}`, 120, 60);
  if (!limit.ok) return NextResponse.json({ error: "Too many requests. Try again in a moment." }, { status: 429 });
  try {
    const flow = await marketFlow(market);
    return NextResponse.json({ buyShare: flow?.buyShare ?? null, minutes: flow?.minutes ?? null }, { headers: { "cache-control": "no-store" } });
  } catch {
    return NextResponse.json({ error: "Hyperliquid can't be reached right now. Try again in a moment." }, { status: 502 });
  }
}
