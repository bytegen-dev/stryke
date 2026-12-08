import { NextResponse } from "next/server";
import { hashSecret } from "@/lib/hash.ts";
import { getMarkets } from "@/lib/perps/markets.ts";
import { getVenueMarkets } from "@/lib/perps/venues.ts";
import { hitRateLimit } from "@/lib/rateLimit.ts";
import { callerIp } from "@/lib/server/auth.ts";

/**
 * Hyperliquid's perpetual markets, busiest first: crypto and the stock and pre-IPO markets on the xyz exchange, with price, 24-hour change, funding and highest leverage.
 *
 *   GET /api/perps/markets   ->   { markets: PerpMarket[] }
 *   GET /api/perps/markets?venue=all   ->   { markets, venues: { hyperliquid, jupiter, phoenix: PerpMarket[] } }   (Jupiter's and Phoenix's under their chain names, "jup:SOL" and "phx:SOL")
 *
 * Public data; read at most once every few seconds for everyone. 429 too many, 502 Hyperliquid is unavailable.
 */
export async function GET(request: Request) {
  const limit = await hitRateLimit(`perp-markets:${hashSecret(callerIp(request)).slice(0, 16)}`, 120, 60);
  if (!limit.ok) return NextResponse.json({ error: "Too many requests. Try again in a moment." }, { status: 429, headers: { "retry-after": String(limit.resetSeconds) } });
  try {
    if (new URL(request.url).searchParams.get("venue") === "all") {
      const { by } = await getVenueMarkets();
      const sort = (l: typeof by.hyperliquid) => [...l].sort((a, b) => b.dayVolumeUsd - a.dayVolumeUsd);
      const venues = { hyperliquid: sort(by.hyperliquid), jupiter: sort(by.jupiter), phoenix: sort(by.phoenix) };
      return NextResponse.json({ markets: venues.hyperliquid, venues }, { headers: { "cache-control": "no-store" } });
    }
    const markets = [...(await getMarkets())].sort((a, b) => b.dayVolumeUsd - a.dayVolumeUsd);
    return NextResponse.json({ markets }, { headers: { "cache-control": "no-store" } });
  } catch {
    return NextResponse.json({ error: "Perps markets are unavailable right now. Try again in a moment." }, { status: 502 });
  }
}
