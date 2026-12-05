import { NextResponse } from "next/server";
import { isSolanaAddress } from "@/lib/base58.ts";
import { chainOf, isAddressFor, isChainId } from "@/lib/chain/chains.ts";
import { demoTokenKey, isDemoChain } from "@/lib/paper/book.ts";
import { evmDecimals, mainnetDecimals } from "@/lib/paper/mint.ts";
import { buildSpotMessage, type PaperSide } from "@/lib/paper/message.ts";
import { priceUnits } from "@/lib/paper/price.ts";
import { DEMO_DECIMALS, PAPER_PROGRAM_ID, QUOTE_TTL_SECONDS } from "@/lib/paper/program.ts";
import { priceSigner } from "@/lib/paper/signer.ts";
import { hitRateLimit } from "@/lib/rateLimit.ts";
import { accountFor } from "@/lib/server/auth.ts";
import { fetchQuotes } from "@/lib/tokens/quotes.ts";
import { isMint } from "@/lib/tokens/search.ts";

const NO_STORE = { "cache-control": "no-store" };
const b64 = (bytes: Uint8Array) => Buffer.from(bytes).toString("base64");

/**
 * A signed price for one spot trade in the demo account. Devnet has no real markets, so the price is the token's real one, in dollars with 12 decimals per whole token,
 * signed with the server's key for one trader, one token, one side and one trade number. The program checks the signature and that all of those match, so the price works
 * once, for that trade.
 *
 *   POST /api/paper/price   { mint, side: "buy" | "sell", trader, tradeNumber, chain? }
 *     ->   { key, decimals, price, expiresAt, signer, signature, message }   (price as text; signature and message in base64)
 *
 * `chain` is "solana" (the default) or an EVM chain; `mint` is the token's address there, and `key` is what the program keeps for it (src/lib/paper/book.ts).
 *
 * 400 a request that is not right, 401 not signed in, 404 no price for the token, 429 too many, 502 a price source is unavailable, 503 the demo account is not set up.
 */
export async function POST(request: Request) {
  const account = await accountFor(request);
  if (!account) return NextResponse.json({ error: "Sign in to trade." }, { status: 401, headers: NO_STORE });
  const signer = priceSigner();
  if (!signer) return NextResponse.json({ error: "Demo trading isn't available right now." }, { status: 503, headers: NO_STORE });

  const limit = await hitRateLimit(`paper-price:${account.id}`, 30, 60);
  if (!limit.ok) return NextResponse.json({ error: "Too many requests. Try again in a moment." }, { status: 429, headers: { ...NO_STORE, "retry-after": String(limit.resetSeconds) } });

  const body = (await request.json().catch(() => null)) as { mint?: unknown; side?: unknown; trader?: unknown; tradeNumber?: unknown; chain?: unknown } | null;
  const { mint, side, trader, tradeNumber } = body ?? {};
  const chain = body?.chain ?? "solana";
  if (!isChainId(chain) || !isDemoChain(chain)) return NextResponse.json({ error: "Demo trading isn't available on that chain." }, { status: 400, headers: NO_STORE });
  const c = chainOf(chain);
  const valid = chain === "solana" ? typeof mint === "string" && isMint(mint) : typeof mint === "string" && isAddressFor(chain, mint);
  if (!valid) return NextResponse.json({ error: `That isn't a token address on ${c.label}.` }, { status: 400, headers: NO_STORE });
  if (side !== "buy" && side !== "sell") return NextResponse.json({ error: "Choose buy or sell." }, { status: 400, headers: NO_STORE });
  if (typeof trader !== "string" || !isSolanaAddress(trader)) return NextResponse.json({ error: "Connect the wallet you trade with." }, { status: 400, headers: NO_STORE });
  if (typeof tradeNumber !== "number" || !Number.isSafeInteger(tradeNumber) || tradeNumber < 0) return NextResponse.json({ error: "Reload and try again." }, { status: 400, headers: NO_STORE });

  let quotes: Awaited<ReturnType<typeof fetchQuotes>>;
  let decimals: number | null;
  try {
    [quotes, decimals] = await Promise.all([fetchQuotes(c, [mint as string]), chain === "solana" ? mainnetDecimals(mint as string) : evmDecimals(c, mint as string)]);
  } catch {
    return NextResponse.json({ error: "The price is unavailable right now. Try again in a moment." }, { status: 502, headers: NO_STORE });
  }
  if (decimals === null) return NextResponse.json({ error: `That doesn't look like a token on ${c.label}.` }, { status: 400, headers: NO_STORE });
  // The account counts every token in at most DEMO_DECIMALS places, so an amount of an 18-decimal token still fits the program's 64 bits.
  decimals = Math.min(decimals, DEMO_DECIMALS);
  const price = priceUnits(quotes.get(mint as string)?.price);
  if (price === null) return NextResponse.json({ error: "This token has no price right now, so it can't be traded." }, { status: 404, headers: NO_STORE });

  const key = demoTokenKey(chain, mint as string);
  const expiresAt = BigInt(Math.floor(Date.now() / 1000) + QUOTE_TTL_SECONDS);
  const message = buildSpotMessage({ programId: PAPER_PROGRAM_ID, trader, token: key, side: side as PaperSide, decimals, price, tradeNumber: BigInt(tradeNumber), expiresAt });
  return NextResponse.json({ key, decimals, price: price.toString(), expiresAt: Number(expiresAt), signer: signer.address, signature: b64(signer.sign(message)), message: b64(message) }, { headers: NO_STORE });
}
