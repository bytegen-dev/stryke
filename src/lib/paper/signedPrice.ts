import type { PaperSide } from "./message.ts";

/** A price the server has signed for one trade, as the app needs it to build the transaction. */
export interface SignedPrice {
  mint: string;
  decimals: number;
  priceLamports: bigint;
  /** Seconds since 1970. */
  expiresAt: number;
  /** The key that signed it, and its signature of `message`. */
  signer: string;
  signature: Uint8Array;
  message: Uint8Array;
}

const fromBase64 = (s: string): Uint8Array => Uint8Array.from(atob(s), (c) => c.charCodeAt(0));

/** Asks the server for a price for this trade (trade number `tradeNumber` for `trader`). Throws a plain sentence when there is none. */
export async function fetchSignedPrice(o: { mint: string; side: PaperSide; trader: string; tradeNumber: bigint }): Promise<SignedPrice> {
  const res = await fetch("/api/paper/price", {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify({ mint: o.mint, side: o.side, trader: o.trader, tradeNumber: Number(o.tradeNumber) }),
    cache: "no-store",
  });
  const j = (await res.json().catch(() => null)) as { error?: string; mint?: string; decimals?: number; priceLamports?: string; expiresAt?: number; signer?: string; signature?: string; message?: string } | null;
  if (!res.ok || !j?.priceLamports || !j.signature || !j.message || !j.signer || typeof j.decimals !== "number" || typeof j.expiresAt !== "number") {
    throw new Error(j?.error ?? "The price couldn't be read. Try again.");
  }
  return { mint: o.mint, decimals: j.decimals, priceLamports: BigInt(j.priceLamports), expiresAt: j.expiresAt, signer: j.signer, signature: fromBase64(j.signature), message: fromBase64(j.message) };
}

/** Whether the price still has this many seconds to run. */
export const stillGood = (p: SignedPrice, seconds = 25): boolean => p.expiresAt - Math.floor(Date.now() / 1000) > seconds;
