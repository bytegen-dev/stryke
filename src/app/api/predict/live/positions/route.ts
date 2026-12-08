import { NextResponse } from "next/server";
import { isAddress } from "@solana/kit";
import { hitRateLimit } from "@/lib/rateLimit.ts";
import { accountFor } from "@/lib/server/auth.ts";
import { listPositions } from "@/lib/server/jupiterOrder.ts";

const NO_STORE = { "cache-control": "no-store" };

/** A wallet's open live positions. GET /api/predict/live/positions?wallet=...  ->  { positions }.  401 not signed in, 429 too many, 502 can't be read. */
export async function GET(request: Request) {
  const account = await accountFor(request);
  if (!account) return NextResponse.json({ error: "Sign in first." }, { status: 401, headers: NO_STORE });
  const wallet = new URL(request.url).searchParams.get("wallet");
  if (!wallet || !isAddress(wallet)) return NextResponse.json({ error: "Connect the wallet you trade with." }, { status: 400, headers: NO_STORE });
  const limit = await hitRateLimit(`predict-live-positions:${account.id}`, 60, 60);
  if (!limit.ok) return NextResponse.json({ error: "Too many requests. Try again in a moment." }, { status: 429, headers: NO_STORE });
  const positions = await listPositions(wallet);
  if (!positions) return NextResponse.json({ error: "Your positions can't be read right now." }, { status: 502, headers: NO_STORE });
  return NextResponse.json({ positions }, { headers: NO_STORE });
}
