import { NextResponse } from "next/server";
import { hashSecret } from "@/lib/hash.ts";
import { hitRateLimit } from "@/lib/rateLimit.ts";
import { callerIp } from "@/lib/server/auth.ts";
import { getJupiterStats } from "@/lib/server/jupiterStats.ts";

/**
 * What Jupiter's pool holds for each of its markets (see lib/perps/jupiterStats.ts).
 *
 *   GET   ->   { stats: { SOL?: { longUsd, shortUsd, utilization }, ETH?, BTC? } }
 *
 * 429 too many, 502 the chain can't be read.
 */
export async function GET(request: Request) {
  const limit = await hitRateLimit(`jup-stats:${hashSecret(callerIp(request)).slice(0, 16)}`, 120, 60);
  if (!limit.ok) return NextResponse.json({ error: "Too many requests. Try again in a moment." }, { status: 429 });
  const stats = await getJupiterStats();
  if (!stats) return NextResponse.json({ error: "Jupiter's pool can't be read right now." }, { status: 502 });
  return NextResponse.json({ stats }, { headers: { "cache-control": "no-store" } });
}
