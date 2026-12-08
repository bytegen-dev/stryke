import { NextResponse } from "next/server";
import { hitRateLimit } from "@/lib/rateLimit.ts";
import { accountFor } from "@/lib/server/auth.ts";
import { openMarket } from "@/lib/server/predict.ts";

const NO_STORE = { "cache-control": "no-store" };

/**
 * Opens a practice pool on the chain for a Polymarket question, so it can be traded there. Does nothing when the pool exists already.
 *
 *   POST /api/predict/open   { id }   ->   { ok: true }
 *
 * 400 not a market id, 401 not signed in, 404 not a question the app lists (or too close to its end), 429 too many, 503 not available.
 */
export async function POST(request: Request) {
  const account = await accountFor(request);
  if (!account) return NextResponse.json({ error: "Sign in first." }, { status: 401, headers: NO_STORE });
  const body = (await request.json().catch(() => null)) as { id?: unknown } | null;
  const id = body?.id;
  if (typeof id !== "string" || !/^\d{1,20}$/.test(id)) return NextResponse.json({ error: "Choose a market." }, { status: 400, headers: NO_STORE });
  const limit = await hitRateLimit(`predict-open:${account.id}`, 20, 3600);
  if (!limit.ok) return NextResponse.json({ error: "Too many requests. Try again later." }, { status: 429, headers: NO_STORE });
  const out = await openMarket(id);
  if (out === "opened") return NextResponse.json({ ok: true }, { headers: NO_STORE });
  if (out === "unknown") return NextResponse.json({ error: "That market is not available." }, { status: 404, headers: NO_STORE });
  return NextResponse.json({ error: "Trading on the chain isn't available right now." }, { status: 503, headers: NO_STORE });
}
