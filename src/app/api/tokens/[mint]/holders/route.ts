import { NextResponse } from "next/server";
import { floorHolders } from "@/lib/server/floorHolders.ts";
import { hashSecret } from "@/lib/hash.ts";
import { hitRateLimit } from "@/lib/rateLimit.ts";
import { callerIp } from "@/lib/server/auth.ts";
import { isMint } from "@/lib/tokens/search.ts";

/**
 * A Solana token's biggest holders and what each paid for what it holds, lowest entry first. Each read is a handful of calls, so it is made when asked for, kept for five minutes
 * and limited per caller.
 *
 *   GET /api/tokens/<mint>/holders   ->   { holders: HolderRow[], skipped: number }
 *
 * 400 not a Solana token address, 429 too many, 502 the data sources are unavailable.
 */
export async function GET(request: Request, ctx: { params: Promise<{ mint: string }> }) {
  const { mint } = await ctx.params;
  if (!isMint(mint)) return NextResponse.json({ error: "That isn't a Solana token address." }, { status: 400 });
  const limit = await hitRateLimit(`token-holders:${hashSecret(callerIp(request)).slice(0, 16)}`, 12, 60);
  if (!limit.ok) return NextResponse.json({ error: "Too many requests. Try again in a moment." }, { status: 429, headers: { "retry-after": String(limit.resetSeconds) } });
  const read = await floorHolders(mint);
  if (!read) return NextResponse.json({ error: "The holders can't be read right now." }, { status: 502 });
  return NextResponse.json(read, { headers: { "cache-control": "no-store" } });
}
