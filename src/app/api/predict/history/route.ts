import { NextResponse } from "next/server";
import { POLY_ID_BASE } from "@/lib/predict/program.ts";
import { hitRateLimit } from "@/lib/rateLimit.ts";
import { accountFor } from "@/lib/server/auth.ts";
import { chanceOver } from "@/lib/server/jupiterMarket.ts";

const NO_STORE = { "cache-control": "no-store" };

/** The chance of YES over time for a practice market that comes from Polymarket, from Polymarket's own price history. GET /api/predict/history?id=...&range=1d|1w|all  ->  { history: [{ t, p }] }  (empty when there is none). */
export async function GET(request: Request) {
  const account = await accountFor(request);
  if (!account) return NextResponse.json({ error: "Sign in first." }, { status: 401, headers: NO_STORE });
  const url = new URL(request.url);
  const id = url.searchParams.get("id") ?? "";
  if (!/^\d{1,30}$/.test(id) || BigInt(id) < POLY_ID_BASE) return NextResponse.json({ history: [] }, { headers: NO_STORE });
  const limit = await hitRateLimit(`predict-history:${account.id}`, 60, 60);
  if (!limit.ok) return NextResponse.json({ error: "Too many requests. Try again in a moment." }, { status: 429, headers: NO_STORE });
  try {
    const res = await fetch(`https://gamma-api.polymarket.com/markets/${(BigInt(id) - POLY_ID_BASE).toString()}`, { headers: { accept: "application/json" }, signal: AbortSignal.timeout(8_000) });
    if (!res.ok) return NextResponse.json({ history: [] }, { headers: NO_STORE });
    const row = (await res.json()) as { clobTokenIds?: string };
    const history = await chanceOver({ provider: "polymarket", clobTokenIds: row.clobTokenIds }, url.searchParams.get("range") ?? "all");
    return NextResponse.json({ history }, { headers: NO_STORE });
  } catch {
    return NextResponse.json({ history: [] }, { headers: NO_STORE });
  }
}
