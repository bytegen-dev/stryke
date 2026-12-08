import type { PerpMarket } from "../perps/markets.ts";
import { fillPrice } from "../perps/markets.ts";
import { TAKER_FEE } from "../perps/paper.ts";
import { buildPerpMessage, type PerpPriceAction } from "./message.ts";
import { priceUnits } from "./price.ts";
import { PAPER_PROGRAM_ID, PRICE_SCALE, QUOTE_TTL_SECONDS } from "./program.ts";
import type { PriceSigner } from "./signer.ts";

/** What the server answers for a perp price: the numbers as text (they are bigints) and the signature and message in base64. */
export interface PerpPriceAnswer {
  fillPx: string;
  markPx: string;
  oraclePx: string;
  fundingHourly: string;
  feePpm: number;
  maxLeverage: number;
  szDecimals: number;
  expiresAt: number;
  signer: string;
  signature: string;
  message: string;
}

/**
 * Signs a market's prices for one action by one trader: the fill for that side (an open long and a close of a short buy; an open short and a close of a long sell), the
 * mark and oracle prices, and the hourly funding rate, all from Hyperliquid's market at this moment. Null when the market can't be priced. `closingSide` is the side a
 * close or settle fills on. Server only.
 */
export function signPerpPrice(o: { market: PerpMarket; action: PerpPriceAction; closingSide?: "buy" | "sell"; trader: string; number: bigint; signer: PriceSigner; ttl?: number; now?: number }): PerpPriceAnswer | null {
  const m = o.market;
  const side = o.action === "open-long" ? "buy" : o.action === "open-short" ? "sell" : (o.closingSide ?? "sell");
  const fillPx = priceUnits(fillPrice(m, side));
  const markPx = priceUnits(m.markPx);
  const oraclePx = priceUnits(m.oraclePx);
  if (!fillPx || !markPx || !oraclePx || !Number.isFinite(m.fundingHourly) || m.maxLeverage < 1 || m.maxLeverage > 255 || m.szDecimals > 8) return null;
  const fundingHourly = BigInt(Math.round(m.fundingHourly * PRICE_SCALE));
  const feePpm = Math.round((m.takerFee ?? TAKER_FEE) * 1_000_000);
  if (feePpm < 0 || feePpm > 10_000) return null;
  const expiresAt = BigInt(Math.floor((o.now ?? Date.now()) / 1000) + (o.ttl ?? QUOTE_TTL_SECONDS));
  const message = buildPerpMessage({ programId: PAPER_PROGRAM_ID, trader: o.trader, market: m.name, action: o.action, fillPx, markPx, oraclePx, fundingHourly, maxLeverage: m.maxLeverage, szDecimals: m.szDecimals, feePpm, number: o.number, expiresAt });
  const b64 = (b: Uint8Array) => Buffer.from(b).toString("base64");
  return { fillPx: fillPx.toString(), markPx: markPx.toString(), oraclePx: oraclePx.toString(), fundingHourly: fundingHourly.toString(), maxLeverage: m.maxLeverage, szDecimals: m.szDecimals, feePpm, expiresAt: Number(expiresAt), signer: o.signer.address, signature: b64(o.signer.sign(message)), message: b64(message) };
}
