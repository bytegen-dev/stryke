import { NextResponse } from "next/server";
import { hashSecret } from "@/lib/hash.ts";
import { planPosition } from "@/lib/research/lp.ts";
import { hitRateLimit } from "@/lib/rateLimit.ts";
import { callerIp } from "@/lib/server/auth.ts";
import { isMint } from "@/lib/tokens/search.ts";
import { poolForPlanner, solanaPairs } from "@/lib/server/research.ts";

const NO_STORE = { "cache-control": "no-store" };

/**
 * What a liquidity position would have done in each of a token's deepest Solana pools over the last `days` days (7 to 90): fees against impermanent loss, for a full-range position
 * of `amount` dollars. Pools whose fee is not published are listed apart, not guessed.
 *
 *   GET /api/research/lp?mint=<address>&amount=1000&days=30   ->   { pools: PlanResult[], skipped: number }
 */
export async function GET(request: Request) {
  const q = new URL(request.url).searchParams;
  const mint = q.get("mint") ?? "";
  const amount = Number(q.get("amount") ?? 1000);
  const days = Math.min(90, Math.max(7, Math.floor(Number(q.get("days") ?? 30))));
  if (!isMint(mint)) return NextResponse.json({ error: "That isn't a Solana token address." }, { status: 400, headers: NO_STORE });
  if (!(amount >= 10 && amount <= 10_000_000)) return NextResponse.json({ error: "Use an amount between $10 and $10,000,000." }, { status: 400, headers: NO_STORE });
  const limit = await hitRateLimit(`research-lp:${hashSecret(callerIp(request)).slice(0, 16)}`, 10, 60);
  if (!limit.ok) return NextResponse.json({ error: "Too many requests. Try again in a moment." }, { status: 429, headers: { ...NO_STORE, "retry-after": String(limit.resetSeconds) } });
  try {
    const pairs = (await solanaPairs(mint)).slice(0, 4);
    if (pairs.length === 0) return NextResponse.json({ error: "No trading pool was found for this token." }, { status: 404, headers: NO_STORE });
    const inputs = await Promise.all(pairs.map((p) => poolForPlanner(p, days).catch(() => null)));
    const pools = inputs.flatMap((p) => (p ? [planPosition(p, amount)] : [])).filter((r): r is NonNullable<typeof r> => r !== null).sort((a, b) => b.netUsd - a.netUsd);
    return NextResponse.json({ pools, skipped: pairs.length - pools.length }, { headers: NO_STORE });
  } catch {
    return NextResponse.json({ error: "The pool data is unavailable right now. Try again in a moment." }, { status: 502, headers: NO_STORE });
  }
}
