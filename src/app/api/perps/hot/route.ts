import { NextResponse } from "next/server";
import { hashSecret } from "@/lib/hash.ts";
import { hitRateLimit } from "@/lib/rateLimit.ts";
import { callerIp } from "@/lib/server/auth.ts";
import { hotMarkets } from "@/lib/server/hotMarkets.ts";

export const maxDuration = 60;

/** GET: the markets the month's best Hyperliquid traders hold the most of, long against short: { markets: [{ coin, long, short, traders }] }. 429 too many, 502 Hyperliquid can't be reached. */
export async function GET(request: Request) {
  const limit = await hitRateLimit(`perps-hot:${hashSecret(callerIp(request)).slice(0, 16)}`, 60, 60);
  if (!limit.ok) return NextResponse.json({ error: "Too many requests. Try again in a moment." }, { status: 429 });
  try {
    return NextResponse.json({ markets: await hotMarkets() }, { headers: { "cache-control": "no-store" } });
  } catch {
    return NextResponse.json({ error: "Hyperliquid can't be reached right now. Try again in a moment." }, { status: 502 });
  }
}
