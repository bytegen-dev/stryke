import { NextResponse } from "next/server";
import { hashSecret } from "@/lib/hash.ts";
import { WINDOWS, type TraderSort, type Window } from "@/lib/perps/traders.ts";
import { hitRateLimit } from "@/lib/rateLimit.ts";
import { callerIp } from "@/lib/server/auth.ts";
import { topTraders } from "@/lib/server/traders.ts";

export const maxDuration = 60;

/**
 * Hyperliquid's best traders, from its public leaderboard.
 *
 *   GET /api/perps/traders?window=day|week|month|allTime&sort=pnl|roi&limit=50   ->   { traders, total, at }
 *
 * Each trader has an address, a name (often empty), the account's value, and profit, return and volume for every window. Public data, kept for half an hour.
 * 429 too many, 502 Hyperliquid's leaderboard is unavailable.
 */
export async function GET(request: Request) {
  const limit = await hitRateLimit(`perp-traders:${hashSecret(callerIp(request)).slice(0, 16)}`, 60, 60);
  if (!limit.ok) return NextResponse.json({ error: "Too many requests. Try again in a moment." }, { status: 429, headers: { "retry-after": String(limit.resetSeconds) } });
  const url = new URL(request.url);
  const window = (WINDOWS as string[]).includes(url.searchParams.get("window") ?? "") ? (url.searchParams.get("window") as Window) : "month";
  const sort: TraderSort = url.searchParams.get("sort") === "roi" ? "roi" : "pnl";
  const count = Math.min(100, Math.max(1, Math.floor(Number(url.searchParams.get("limit"))) || 50));
  try {
    return NextResponse.json(await topTraders(window, sort, count), { headers: { "cache-control": "no-store" } });
  } catch {
    return NextResponse.json({ error: "The top traders are unavailable right now. Try again in a moment." }, { status: 502 });
  }
}
