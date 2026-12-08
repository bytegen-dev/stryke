import { NextResponse } from "next/server";
import { isSolanaAddress } from "@/lib/base58.ts";
import { readPaperAccount } from "@/lib/paper/account.ts";
import { signPerpPrice } from "@/lib/paper/perpPrice.ts";
import { priceSigner } from "@/lib/paper/signer.ts";
import { getVenueMarkets } from "@/lib/perps/venues.ts";
import { hitRateLimit } from "@/lib/rateLimit.ts";
import { accountFor } from "@/lib/server/auth.ts";
import { solanaEndpoint } from "@/lib/chain/solanaRpc.ts";

const NO_STORE = { "cache-control": "no-store" };

/**
 * Signed prices for one perp order in the demo account: the market's price at this moment from its provider (Hyperliquid, Jupiter as "jup:SOL" or Phoenix as "phx:SOL"; the fill for the order's side, the mark, the oracle and the hourly funding
 * rate), signed for one trader, one market, one action and one trade number. The program checks it all, so the prices work once, for that order.
 *
 *   POST /api/paper/perp-price   { market, action: "open-long" | "open-short" | "close", trader, tradeNumber }
 *     ->   { fillPx, markPx, oraclePx, fundingHourly, maxLeverage, szDecimals, expiresAt, signer, signature, message }
 *
 * A close fills on the side that closes the position, read from the trader's account.
 *
 * 400 a request that is not right, 401 not signed in, 404 no such market or position, 429 too many, 502 Hyperliquid can't be reached, 503 not set up.
 */
export async function POST(request: Request) {
  const account = await accountFor(request);
  if (!account) return NextResponse.json({ error: "Sign in to trade." }, { status: 401, headers: NO_STORE });
  const signer = priceSigner();
  if (!signer) return NextResponse.json({ error: "Demo trading isn't available right now." }, { status: 503, headers: NO_STORE });
  const limit = await hitRateLimit(`paper-price:${account.id}`, 30, 60);
  if (!limit.ok) return NextResponse.json({ error: "Too many requests. Try again in a moment." }, { status: 429, headers: { ...NO_STORE, "retry-after": String(limit.resetSeconds) } });

  const body = (await request.json().catch(() => null)) as { market?: unknown; action?: unknown; trader?: unknown; tradeNumber?: unknown } | null;
  const { market, action, trader, tradeNumber } = body ?? {};
  if (typeof market !== "string" || !market || market.length > 32) return NextResponse.json({ error: "Choose a market." }, { status: 400, headers: NO_STORE });
  if (action !== "open-long" && action !== "open-short" && action !== "close") return NextResponse.json({ error: "Choose long, short or close." }, { status: 400, headers: NO_STORE });
  if (typeof trader !== "string" || !isSolanaAddress(trader)) return NextResponse.json({ error: "Connect the wallet you trade with." }, { status: 400, headers: NO_STORE });
  if (typeof tradeNumber !== "number" || !Number.isSafeInteger(tradeNumber) || tradeNumber < 0) return NextResponse.json({ error: "Reload and try again." }, { status: 400, headers: NO_STORE });

  let m;
  let closingSide: "buy" | "sell" | undefined;
  try {
    m = (await getVenueMarkets()).all.get(market);
    if (action === "close") {
      const demo = await readPaperAccount(trader, solanaEndpoint("devnet"));
      const held = demo?.perps.find((p) => p.market === market);
      if (!held) return NextResponse.json({ error: "That position isn't open any more." }, { status: 404, headers: NO_STORE });
      closingSide = held.side === "long" ? "sell" : "buy";
    }
  } catch {
    return NextResponse.json({ error: "Prices are unavailable right now. Try again in a moment." }, { status: 502, headers: NO_STORE });
  }
  if (!m) return NextResponse.json({ error: "That market isn't available." }, { status: 404, headers: NO_STORE });
  const signed = signPerpPrice({ market: m, action, closingSide, trader, number: BigInt(tradeNumber), signer });
  if (!signed) return NextResponse.json({ error: `${m.symbol} can't be priced right now. Try again in a moment.` }, { status: 404, headers: NO_STORE });
  return NextResponse.json(signed, { headers: NO_STORE });
}
