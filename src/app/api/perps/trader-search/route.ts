import { NextResponse } from "next/server";
import { hashSecret } from "@/lib/hash.ts";
import { hitRateLimit } from "@/lib/rateLimit.ts";
import { callerIp } from "@/lib/server/auth.ts";
import { searchTraders } from "@/lib/server/traders.ts";

export const maxDuration = 60;

/** GET ?q=name or 0x address: Hyperliquid traders matching it, from the public leaderboard: { traders } (at most 8). 400 nothing typed, 429 too many, 502 the leaderboard is unavailable. */
export async function GET(request: Request) {
  const q = (new URL(request.url).searchParams.get("q") ?? "").trim().slice(0, 60);
  if (q.length < 2) return NextResponse.json({ error: "Type a trader's name or address." }, { status: 400 });
  const limit = await hitRateLimit(`perps-trader-search:${hashSecret(callerIp(request)).slice(0, 16)}`, 120, 60);
  if (!limit.ok) return NextResponse.json({ error: "Too many requests. Try again in a moment." }, { status: 429 });
  try {
    return NextResponse.json({ traders: await searchTraders(q) }, { headers: { "cache-control": "no-store" } });
  } catch {
    return NextResponse.json({ error: "Traders can't be searched right now. Try again in a moment." }, { status: 502 });
  }
}
