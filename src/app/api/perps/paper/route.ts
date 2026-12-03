import { NextResponse } from "next/server";
import { hitRateLimit } from "@/lib/rateLimit.ts";
import { accountFor } from "@/lib/server/auth.ts";
import { parseAction, runPaperPerps } from "@/lib/server/paperPerps.ts";

const NO_STORE = { "cache-control": "no-store" };

/**
 * The signed-in account's paper perps: practice with leverage on Hyperliquid's real prices, with paper USDC kept on this server. Nothing goes to Hyperliquid.
 *
 *   GET                                                                        ->   { account: AccountView }, settled to now (funding, stops, take-profits, liquidation)
 *   POST { action: "open", market, side, margin, leverage, stopPx?, trims? }   ->   { account }
 *   POST { action: "close", id, fraction }                                     ->   { account }
 *   POST { action: "exits", id, stopPx?, trims? }                              ->   { account }   (null removes)
 *   POST { action: "reset" }                                                   ->   { account }   (back to the starting paper USDC)
 *
 * 401 not signed in, 400 an order that can't be placed (the reason is in `error`, with the account as it is), 429 too many, 502 Hyperliquid's prices are unavailable.
 */
export async function GET(request: Request) {
  const account = await accountFor(request);
  if (!account) return NextResponse.json({ error: "Connect your wallet first." }, { status: 401, headers: NO_STORE });
  try {
    const r = await runPaperPerps(account.id);
    return NextResponse.json({ account: r.view }, { headers: NO_STORE });
  } catch {
    return NextResponse.json({ error: "Prices are unavailable right now. Try again in a moment." }, { status: 502, headers: NO_STORE });
  }
}

export async function POST(request: Request) {
  const account = await accountFor(request);
  if (!account) return NextResponse.json({ error: "Connect your wallet first." }, { status: 401, headers: NO_STORE });
  const limit = await hitRateLimit(`paper-perps:${account.id}`, 60, 60);
  if (!limit.ok) return NextResponse.json({ error: "Too many orders. Try again in a moment." }, { status: 429, headers: { ...NO_STORE, "retry-after": String(limit.resetSeconds) } });
  const action = parseAction(await request.json().catch(() => null));
  if (!action) return NextResponse.json({ error: "That order isn't complete." }, { status: 400, headers: NO_STORE });
  try {
    const r = await runPaperPerps(account.id, action);
    if (!r.ok) return NextResponse.json({ error: r.error, account: r.view }, { status: 400, headers: NO_STORE });
    return NextResponse.json({ account: r.view }, { headers: NO_STORE });
  } catch {
    return NextResponse.json({ error: "Prices are unavailable right now. Try again in a moment." }, { status: 502, headers: NO_STORE });
  }
}
