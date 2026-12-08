import { NextResponse } from "next/server";
import { isAddress } from "@solana/kit";
import { hitRateLimit } from "@/lib/rateLimit.ts";
import { accountFor } from "@/lib/server/auth.ts";
import { buildPositionTx, liveTradingOn } from "@/lib/server/jupiterOrder.ts";

const NO_STORE = { "cache-control": "no-store" };

/**
 * Builds the transaction that sells a whole live position or collects a settled one. Nothing is signed or sent here.
 *
 *   POST /api/predict/live/position   { wallet, position, action: "close" | "claim" }   ->   { tx }
 */
export async function POST(request: Request) {
  if (!liveTradingOn()) return NextResponse.json({ error: "Live trading isn't available right now." }, { status: 403, headers: NO_STORE });
  const account = await accountFor(request);
  if (!account) return NextResponse.json({ error: "Sign in first." }, { status: 401, headers: NO_STORE });
  const b = (await request.json().catch(() => null)) as Record<string, unknown> | null;
  if (typeof b?.wallet !== "string" || !isAddress(b.wallet) || typeof b.position !== "string" || !isAddress(b.position) || (b.action !== "close" && b.action !== "claim")) {
    return NextResponse.json({ error: "Choose one of your positions." }, { status: 400, headers: NO_STORE });
  }
  const limit = await hitRateLimit(`predict-live-position:${account.id}`, 20, 60);
  if (!limit.ok) return NextResponse.json({ error: "Too many requests. Try again in a moment." }, { status: 429, headers: NO_STORE });
  const out = await buildPositionTx(b.action, b.wallet, b.position);
  if (!out.ok) return NextResponse.json({ error: out.error }, { status: out.status, headers: NO_STORE });
  return NextResponse.json({ tx: out.tx }, { headers: NO_STORE });
}
