/** Wrapped SOL mint on Solana (Jupiter uses it for SOL swaps). */
const WSOL = "So11111111111111111111111111111111111111112";

/** Slippage in basis points (0.5%). */
const SLIPPAGE_BPS = 50;

/** What a buy or sell against the CoTrader proposed. */
export interface SwapInput {
  /** The wallet paying for the swap (must be the one connected for signing). */
  from: string;
  /** Buy or sell. */
  side: "buy" | "sell";
  /** The token mint being bought or sold. */
  mint: string;
  /** How much, in the token's natural units. For a buy this is how much SOL to spend; for a sell this is how much of the token to sell. */
  amount: number;
  /** The token's decimals, to turn the amount into the smallest unit. Defaults to 9 for SOL and 6 otherwise. */
  decimals?: number;
}

interface QuoteResponse {
  inputMint: string;
  outputMint: string;
  inAmount: string;
  outAmount: string;
  otherAmountThreshold: string;
  routePlan: unknown[];
  priceImpactPct: string;
}

/**
 * Builds a Jupiter swap transaction as raw wire bytes, ready for a wallet to sign and send. Buys spend SOL and receives `mint`; sells spend `mint` and receives SOL.
 * Returns null (throws a clear error) when Jupiter cannot find a route or the request fails.
 */
export async function buildSwapTx(input: SwapInput): Promise<Uint8Array> {
  // A buy's amount is in SOL (9 decimals); a sell's is in the token, which defaults to 6.
  const decimals = input.decimals ?? (input.side === "buy" ? 9 : 6);
  const rawAmount = Math.round(input.amount * 10 ** decimals);
  const inputMint = input.side === "buy" ? WSOL : input.mint;
  const outputMint = input.side === "buy" ? input.mint : WSOL;

  const quoteUrl = new URL("https://quote-api.jup.ag/v6/quote");
  quoteUrl.searchParams.set("inputMint", inputMint);
  quoteUrl.searchParams.set("outputMint", outputMint);
  quoteUrl.searchParams.set("amount", String(rawAmount));
  quoteUrl.searchParams.set("slippageBps", String(SLIPPAGE_BPS));

  const quoteRes = await fetch(quoteUrl.toString());
  if (!quoteRes.ok) throw new Error(`Jupiter could not price this swap (${quoteRes.status}).`);
  const quote = (await quoteRes.json()) as QuoteResponse;
  if (!quote?.routePlan || quote.routePlan.length === 0) throw new Error("Jupiter could not find a route for this swap.");

  const swapRes = await fetch("https://quote-api.jup.ag/v6/swap", {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify({ quoteResponse: quote, userPublicKey: input.from, wrapUnwrapSol: true }),
  });
  if (!swapRes.ok) throw new Error(`Jupiter could not build the swap (${swapRes.status}).`);
  const swap = (await swapRes.json()) as { swapTransaction: string };
  if (!swap.swapTransaction) throw new Error("Jupiter did not return a swap transaction.");

  // Jupiter returns the transaction as base64; the wallet signs raw bytes.
  return Uint8Array.from(atob(swap.swapTransaction), (c) => c.charCodeAt(0));
}
