import { NextResponse } from "next/server";
import { isSolanaAddress } from "@/lib/base58.ts";
import { CHAINS, chainOf, isAddressFor, isChainId } from "@/lib/chain/chains.ts";
import { isUsdChain, tokenKey } from "@/lib/paper/book.ts";
import { evmDecimals, mainnetDecimals } from "@/lib/paper/mint.ts";
import { buildQuoteMessage, type PaperSide } from "@/lib/paper/message.ts";
import { priceInLamports, priceInUsdUnits } from "@/lib/paper/price.ts";
import { PAPER_PROGRAM_ID, QUOTE_TTL_SECONDS } from "@/lib/paper/program.ts";
import { priceSigner } from "@/lib/paper/signer.ts";
import { hitRateLimit } from "@/lib/rateLimit.ts";
import { accountFor } from "@/lib/server/auth.ts";
import { fetchQuotes } from "@/lib/tokens/quotes.ts";
import { isMint } from "@/lib/tokens/search.ts";
import { WSOL } from "@/lib/wallet/swap.ts";

const NO_STORE = { "cache-control": "no-store" };
const b64 = (bytes: Uint8Array) => Buffer.from(bytes).toString("base64");

/**
 * A signed price for one paper trade. Devnet has no real markets, so the price is a real one from mainnet, in paper lamports per whole token, signed with the server's
 * key for one trader, one token, one side and one trade number. The program checks the signature and that all of those match, so the price works once, for that trade.
 *
 *   POST /api/paper/price   { mint, side: "buy" | "sell", trader, tradeNumber }
 *     ->   { mint, decimals, priceLamports, expiresAt, signer, signature, message }   (the number fields as text or seconds; signature and message in base64)
 *
 * With `chain` (an EVM chain), `mint` is a token's address on that chain and the price is for the pUSD account: dollars with nine decimals per whole token, signed under
 * pUSD's tag, and the `mint` answered is the token key the program keeps (the chain and the address, see src/lib/paper/book.ts).
 *
 * 400 a request that is not right, 401 not signed in, 404 no price for the token, 429 too many, 502 a price source is unavailable, 503 paper trading is not set up.
 */
export async function POST(request: Request) {
  const account = await accountFor(request);
  if (!account) return NextResponse.json({ error: "Sign in to trade." }, { status: 401, headers: NO_STORE });
  const signer = priceSigner();
  if (!signer) return NextResponse.json({ error: "Paper trading isn't available right now." }, { status: 503, headers: NO_STORE });

  const limit = await hitRateLimit(`paper-price:${account.id}`, 30, 60);
  if (!limit.ok) return NextResponse.json({ error: "Too many requests. Try again in a moment." }, { status: 429, headers: { ...NO_STORE, "retry-after": String(limit.resetSeconds) } });

  const body = (await request.json().catch(() => null)) as { mint?: unknown; side?: unknown; trader?: unknown; tradeNumber?: unknown; chain?: unknown } | null;
  const { mint, side, trader, tradeNumber, chain } = body ?? {};
  if (chain !== undefined) return usdPrice(body, signer);
  if (typeof mint !== "string" || !isMint(mint)) return NextResponse.json({ error: "That isn't a Solana token address." }, { status: 400, headers: NO_STORE });
  if (side !== "buy" && side !== "sell") return NextResponse.json({ error: "Choose buy or sell." }, { status: 400, headers: NO_STORE });
  if (typeof trader !== "string" || !isSolanaAddress(trader)) return NextResponse.json({ error: "Connect the wallet you trade with." }, { status: 400, headers: NO_STORE });
  if (typeof tradeNumber !== "number" || !Number.isSafeInteger(tradeNumber) || tradeNumber < 0) return NextResponse.json({ error: "Reload and try again." }, { status: 400, headers: NO_STORE });

  let quotes: Awaited<ReturnType<typeof fetchQuotes>>;
  let decimals: number | null;
  try {
    [quotes, decimals] = await Promise.all([fetchQuotes(CHAINS.solana, [WSOL, mint]), mainnetDecimals(mint)]);
  } catch {
    return NextResponse.json({ error: "The price is unavailable right now. Try again in a moment." }, { status: 502, headers: NO_STORE });
  }
  if (decimals === null) return NextResponse.json({ error: "That doesn't look like a token on Solana." }, { status: 400, headers: NO_STORE });
  const priceLamports = priceInLamports(quotes.get(mint)?.price, quotes.get(WSOL)?.price);
  if (priceLamports === null) return NextResponse.json({ error: "This token has no price right now, so it can't be traded." }, { status: 404, headers: NO_STORE });

  const expiresAt = BigInt(Math.floor(Date.now() / 1000) + QUOTE_TTL_SECONDS);
  const message = buildQuoteMessage({ programId: PAPER_PROGRAM_ID, trader, mint, side: side as PaperSide, decimals, priceLamports, tradeNumber: BigInt(tradeNumber), expiresAt });
  return NextResponse.json(
    { mint, decimals, priceLamports: priceLamports.toString(), expiresAt: Number(expiresAt), signer: signer.address, signature: b64(signer.sign(message)), message: b64(message) },
    { headers: NO_STORE },
  );
}

/** The checks a price request needs whatever the account: buy or sell, the trader's Solana wallet, and a trade number. An answer when one fails. */
function badRequest(side: unknown, trader: unknown, tradeNumber: unknown): NextResponse | null {
  if (side !== "buy" && side !== "sell") return NextResponse.json({ error: "Choose buy or sell." }, { status: 400, headers: NO_STORE });
  if (typeof trader !== "string" || !isSolanaAddress(trader)) return NextResponse.json({ error: "Connect the wallet you trade with." }, { status: 400, headers: NO_STORE });
  if (typeof tradeNumber !== "number" || !Number.isSafeInteger(tradeNumber) || tradeNumber < 0) return NextResponse.json({ error: "Reload and try again." }, { status: 400, headers: NO_STORE });
  return null;
}

/** A pUSD price: a token on an EVM chain, in dollars with nine decimals per whole token, signed under pUSD's tag for its token key. */
async function usdPrice(body: { mint?: unknown; side?: unknown; trader?: unknown; tradeNumber?: unknown; chain?: unknown } | null, signer: NonNullable<ReturnType<typeof priceSigner>>) {
  const { mint, side, trader, tradeNumber, chain } = body ?? {};
  if (!isChainId(chain) || !isUsdChain(chain)) return NextResponse.json({ error: "Paper trading isn't available on that chain." }, { status: 400, headers: NO_STORE });
  const c = chainOf(chain);
  if (typeof mint !== "string" || !isAddressFor(chain, mint)) return NextResponse.json({ error: `That isn't a token address on ${c.label}.` }, { status: 400, headers: NO_STORE });
  const bad = badRequest(side, trader, tradeNumber);
  if (bad) return bad;

  let quotes: Awaited<ReturnType<typeof fetchQuotes>>;
  let decimals: number | null;
  try {
    [quotes, decimals] = await Promise.all([fetchQuotes(c, [mint]), evmDecimals(c, mint)]);
  } catch {
    return NextResponse.json({ error: "The price is unavailable right now. Try again in a moment." }, { status: 502, headers: NO_STORE });
  }
  if (decimals === null) return NextResponse.json({ error: `That doesn't look like a token on ${c.label}.` }, { status: 400, headers: NO_STORE });
  const priceLamports = priceInUsdUnits(quotes.get(mint)?.price);
  if (priceLamports === null) return NextResponse.json({ error: "This token has no price right now, so it can't be traded." }, { status: 404, headers: NO_STORE });

  const key = tokenKey(chain, mint);
  const expiresAt = BigInt(Math.floor(Date.now() / 1000) + QUOTE_TTL_SECONDS);
  const message = buildQuoteMessage({ book: "usd", programId: PAPER_PROGRAM_ID, trader: trader as string, mint: key, side: side as PaperSide, decimals, priceLamports, tradeNumber: BigInt(tradeNumber as number), expiresAt });
  return NextResponse.json(
    { mint: key, decimals, priceLamports: priceLamports.toString(), expiresAt: Number(expiresAt), signer: signer.address, signature: b64(signer.sign(message)), message: b64(message) },
    { headers: NO_STORE },
  );
}
