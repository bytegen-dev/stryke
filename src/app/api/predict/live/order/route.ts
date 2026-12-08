import { NextResponse } from "next/server";
import { isAddress } from "@solana/kit";
import { MIN_ORDER_USD } from "@/lib/predict/live.ts";
import { hitRateLimit } from "@/lib/rateLimit.ts";
import { accountFor } from "@/lib/server/auth.ts";
import { buildBuyOrder, liveTradingOn, maxOrderUsd } from "@/lib/server/jupiterOrder.ts";

const NO_STORE = { "cache-control": "no-store" };

/**
 * Builds a live buy order on Jupiter's prediction markets (real USDC, from the person's own wallet). Real money, so a cap per order applies. Nothing is signed or sent here: `tx`
 * is for the wallet to sign and send.
 *
 *   POST /api/predict/live/order   { wallet, marketId, side: "yes" | "no", dollars }   ->   { tx, contracts, maxOrderUsd }
 *
 * 400 not an order that can be placed, 401 not signed in, 403 off or not in the region, 429 too many, 502 Jupiter can't be reached.
 */
export async function POST(request: Request) {
  if (!liveTradingOn()) return NextResponse.json({ error: "Live trading isn't available right now." }, { status: 403, headers: NO_STORE });
  const account = await accountFor(request);
  if (!account) return NextResponse.json({ error: "Sign in first." }, { status: 401, headers: NO_STORE });
  const b = (await request.json().catch(() => null)) as Record<string, unknown> | null;
  const wallet = b?.wallet;
  const marketId = b?.marketId;
  const dollars = Number(b?.dollars);
  if (typeof wallet !== "string" || !isAddress(wallet)) return NextResponse.json({ error: "Connect the wallet you trade with." }, { status: 400, headers: NO_STORE });
  if (typeof marketId !== "string" || !/^[A-Za-z0-9-]{1,64}$/.test(marketId) || (b?.side !== "yes" && b?.side !== "no")) return NextResponse.json({ error: "Choose a market and a side." }, { status: 400, headers: NO_STORE });
  if (!Number.isFinite(dollars) || dollars < MIN_ORDER_USD) return NextResponse.json({ error: `The smallest order is $${MIN_ORDER_USD}.` }, { status: 400, headers: NO_STORE });
  if (dollars > maxOrderUsd()) return NextResponse.json({ error: `For now an order can be at most $${maxOrderUsd()}.` }, { status: 400, headers: NO_STORE });
  const limit = await hitRateLimit(`predict-live-order:${account.id}`, 20, 60);
  if (!limit.ok) return NextResponse.json({ error: "Too many requests. Try again in a moment." }, { status: 429, headers: NO_STORE });
  const out = await buildBuyOrder(wallet, marketId, b.side === "yes", dollars);
  if (!out.ok) return NextResponse.json({ error: out.error }, { status: out.status, headers: NO_STORE });
  return NextResponse.json({ tx: out.tx, contracts: out.contracts, maxOrderUsd: maxOrderUsd() }, { headers: NO_STORE });
}
