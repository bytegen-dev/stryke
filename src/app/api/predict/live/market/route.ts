import { NextResponse } from "next/server";
import { hitRateLimit } from "@/lib/rateLimit.ts";
import { accountFor } from "@/lib/server/auth.ts";
import { liveMarketDetail } from "@/lib/server/jupiterMarket.ts";

const NO_STORE = { "cache-control": "no-store" };

/** One live market with its rules and chance over time. GET /api/predict/live/market?id=...&range=1d|1w|all  ->  { detail }.  401 not signed in, 404 unknown, 429 too many. */
export async function GET(request: Request) {
  const account = await accountFor(request);
  if (!account) return NextResponse.json({ error: "Sign in first." }, { status: 401, headers: NO_STORE });
  const url = new URL(request.url);
  const id = url.searchParams.get("id") ?? "";
  const limit = await hitRateLimit(`predict-live-market:${account.id}`, 60, 60);
  if (!limit.ok) return NextResponse.json({ error: "Too many requests. Try again in a moment." }, { status: 429, headers: NO_STORE });
  const detail = await liveMarketDetail(id, url.searchParams.get("range") ?? "all");
  if (!detail) return NextResponse.json({ error: "That market can't be read right now." }, { status: 404, headers: NO_STORE });
  return NextResponse.json({ detail }, { headers: NO_STORE });
}
