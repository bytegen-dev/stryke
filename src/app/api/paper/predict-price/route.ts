import { NextResponse } from "next/server";
import { isSolanaAddress } from "@/lib/base58.ts";
import { buildPredictMessage } from "@/lib/paper/message.ts";
import { PAPER_PROGRAM_ID, QUOTE_TTL_SECONDS } from "@/lib/paper/program.ts";
import { priceSigner } from "@/lib/paper/signer.ts";
import { sharePrice, SHARE_UNIT } from "@/lib/predict/price.ts";
import { hitRateLimit } from "@/lib/rateLimit.ts";
import { accountFor } from "@/lib/server/auth.ts";
import { polymarketById, ROUND_CUTOFF_SECONDS } from "@/lib/server/polymarket.ts";

const NO_STORE = { "cache-control": "no-store" };
const ROUND_QUOTE_SECONDS = 30;
const fail = (error: string, status: number) => NextResponse.json({ error }, { status, headers: NO_STORE });

/**
 * A signed price for one prediction order in the demo account: Polymarket's ask (to buy) or bid (to sell) for that side, read now and signed for one trader, one question,
 * one side and one trade number. The program checks all of those, so the price works once, for that order.
 *
 *   POST /api/paper/predict-price   { market, side: "yes" | "no", action: "buy" | "sell", trader, tradeNumber }
 *     ->   { market, price, expiresAt, signer, signature, message }   (price as text, with 6 decimals)
 *
 * 400 a request that is not right, 401 not signed in, 404 not a question, 409 no longer trading, 429 too many, 502 Polymarket is unavailable, 503 demo trading is not set up.
 */
export async function POST(request: Request) {
  const account = await accountFor(request);
  if (!account) return fail("Sign in to trade.", 401);
  const signer = priceSigner();
  if (!signer) return fail("Demo trading isn't available right now.", 503);
  const limit = await hitRateLimit(`paper-price:${account.id}`, 30, 60);
  if (!limit.ok) return fail("Too many requests. Try again in a moment.", 429);

  const body = (await request.json().catch(() => null)) as { market?: unknown; side?: unknown; action?: unknown; trader?: unknown; tradeNumber?: unknown } | null;
  const { market, side, action, trader, tradeNumber } = body ?? {};
  if (typeof market !== "string" || !/^\d{1,19}$/.test(market)) return fail("Choose a market.", 400);
  if (side !== "yes" && side !== "no") return fail("Choose yes or no.", 400);
  if (action !== "buy" && action !== "sell") return fail("Choose buy or sell.", 400);
  if (typeof trader !== "string" || !isSolanaAddress(trader)) return fail("Connect the wallet you trade with.", 400);
  if (typeof tradeNumber !== "number" || !Number.isSafeInteger(tradeNumber) || tradeNumber < 0) return fail("Reload and try again.", 400);

  let found: Awaited<ReturnType<typeof polymarketById>>;
  try {
    found = await polymarketById(market);
  } catch {
    return fail("The price is unavailable right now. Try again in a moment.", 502);
  }
  if (!found) return fail("That market is not available.", 404);
  if (!found.tradable) return fail("This market is no longer trading.", 409);

  const price = BigInt(Math.round(sharePrice(found.market, side, action) * SHARE_UNIT));
  // A round's price moves by the second, so its quote is short and never outlives the cut-off.
  const now = Math.floor(Date.now() / 1000);
  const expiresAt = BigInt(found.market.upDown ? Math.min(now + ROUND_QUOTE_SECONDS, found.market.end - ROUND_CUTOFF_SECONDS / 2) : now + QUOTE_TTL_SECONDS);
  const message = buildPredictMessage({ programId: PAPER_PROGRAM_ID, trader, market: BigInt(market), side, action, price, tradeNumber: BigInt(tradeNumber), expiresAt });
  const b64 = (bytes: Uint8Array) => Buffer.from(bytes).toString("base64");
  return NextResponse.json({ market, price: price.toString(), expiresAt: Number(expiresAt), signer: signer.address, signature: b64(signer.sign(message)), message: b64(message) }, { headers: NO_STORE });
}
