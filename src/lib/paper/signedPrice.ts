import type { ChainId } from "../chain/chains.ts";
import type { PaperSide, PerpPriceAction } from "./message.ts";

/** A price the server has signed for one spot trade, as the app needs it to build the transaction. */
export interface SignedPrice {
  /** The token as it was asked for (a Solana mint, or an EVM token's address), its chain, and the key the program keeps for it. */
  token: string;
  chain: ChainId;
  key: string;
  decimals: number;
  /** Dollars for one whole token, with 12 decimals. */
  price: bigint;
  /** Seconds since 1970. */
  expiresAt: number;
  /** The key that signed it, and its signature of `message`. */
  signer: string;
  signature: Uint8Array;
  message: Uint8Array;
}

/** Prices the server has signed for one perp order (or settle), from Hyperliquid's market at that moment. */
export interface SignedPerpPrice {
  market: string;
  action: PerpPriceAction;
  /** With 12 decimals. */
  fillPx: bigint;
  markPx: bigint;
  oraclePx: bigint;
  fundingHourly: bigint;
  maxLeverage: number;
  szDecimals: number;
  feePpm: number;
  expiresAt: number;
  signer: string;
  signature: Uint8Array;
  message: Uint8Array;
}

const fromBase64 = (s: string): Uint8Array => Uint8Array.from(atob(s), (c) => c.charCodeAt(0));

async function post<T>(url: string, body: object): Promise<T> {
  const res = await fetch(url, { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify(body), cache: "no-store" });
  const j = (await res.json().catch(() => null)) as (T & { error?: string }) | null;
  if (!res.ok || !j || j.error) throw new Error(j?.error ?? "The price couldn't be read. Try again.");
  return j;
}

/** Asks the server for a price for this spot trade (trade number `tradeNumber` for `trader`). Throws a plain sentence when there is none. */
export async function fetchSignedPrice(o: { mint: string; side: PaperSide; trader: string; tradeNumber: bigint; chain?: ChainId }): Promise<SignedPrice> {
  const chain = o.chain ?? "solana";
  const j = await post<{ key: string; decimals: number; price: string; expiresAt: number; signer: string; signature: string; message: string }>("/api/paper/price", { mint: o.mint, side: o.side, trader: o.trader, tradeNumber: Number(o.tradeNumber), chain });
  return { token: o.mint, chain, key: j.key, decimals: j.decimals, price: BigInt(j.price), expiresAt: j.expiresAt, signer: j.signer, signature: fromBase64(j.signature), message: fromBase64(j.message) };
}

/** Asks the server for prices for a perp order: an open on one side, or a close (trade number `tradeNumber` for `trader`). */
export async function fetchPerpPrice(o: { market: string; action: "open-long" | "open-short" | "close"; trader: string; tradeNumber: bigint }): Promise<SignedPerpPrice> {
  const j = await post<{ fillPx: string; markPx: string; oraclePx: string; fundingHourly: string; maxLeverage: number; szDecimals: number; feePpm: number; expiresAt: number; signer: string; signature: string; message: string }>("/api/paper/perp-price", { market: o.market, action: o.action, trader: o.trader, tradeNumber: Number(o.tradeNumber) });
  return {
    market: o.market,
    action: o.action,
    fillPx: BigInt(j.fillPx),
    markPx: BigInt(j.markPx),
    oraclePx: BigInt(j.oraclePx),
    fundingHourly: BigInt(j.fundingHourly),
    maxLeverage: j.maxLeverage,
    szDecimals: j.szDecimals,
    feePpm: j.feePpm,
    expiresAt: j.expiresAt,
    signer: j.signer,
    signature: fromBase64(j.signature),
    message: fromBase64(j.message),
  };
}

/** Whether the price still has this many seconds to run. */
export const stillGood = (p: { expiresAt: number }, seconds = 25): boolean => p.expiresAt - Math.floor(Date.now() / 1000) > seconds;

/** A price the server has signed for one prediction order. `price` is dollars per share with 6 decimals, as text. */
export interface SignedPredictPrice {
  market: string;
  price: string;
  expiresAt: number;
  signer: string;
  signature: Uint8Array;
  message: Uint8Array;
}
