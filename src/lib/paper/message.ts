import { decodeBase58 } from "../base58.ts";
import { marketBytes } from "./book.ts";

/**
 * The exact bytes the server signs for the demo account's program (anchor/programs/paper-trading/src/quote.rs). The program builds the same bytes from what it is asked to
 * do and requires an exact match, so any difference here makes the order fail. Numbers are little-endian.
 */

export type PaperSide = "buy" | "sell";

/** What a perp price is signed for: the person's open or close, or the keeper's settle. */
export type PerpPriceAction = "open-long" | "open-short" | "close" | "settle";
export const PERP_ACTION_BYTE: Record<PerpPriceAction, number> = { "open-long": 1, "open-short": 2, close: 3, settle: 4 };

export interface SpotFields {
  programId: string;
  trader: string;
  /** The token's key (book.ts). */
  token: string;
  side: PaperSide;
  decimals: number;
  /** Dollars for one whole token, with 12 decimals. */
  price: bigint;
  /** The trader's trade number this price is for. It works once, for that trade. */
  tradeNumber: bigint;
  expiresAt: bigint;
}

export interface PerpFields {
  programId: string;
  trader: string;
  market: string;
  action: PerpPriceAction;
  /** Prices with 12 decimals; the hourly funding rate with 12 decimals (positive when longs pay). */
  fillPx: bigint;
  markPx: bigint;
  oraclePx: bigint;
  fundingHourly: bigint;
  maxLeverage: number;
  szDecimals: number;
  /** The taker fee of the venue the prices come from, in millionths (Hyperliquid's is 450). */
  feePpm: number;
  /** The account's trade count (the person's orders) or keeper count (a settle). */
  number: bigint;
  expiresAt: bigint;
}

const SPOT_DOMAIN = new TextEncoder().encode("stryke-demo-spot-v1");
const PERP_DOMAIN = new TextEncoder().encode("stryke-demo-perp-v1");
export const SPOT_MESSAGE_LENGTH = 141;
export const PERP_MESSAGE_LENGTH = 170;

function key(name: string, value: string): Uint8Array {
  const bytes = decodeBase58(value);
  if (bytes?.length !== 32) throw new Error(`${name} is not an address.`);
  return bytes;
}

function writer(length: number) {
  const out = new Uint8Array(length);
  const view = new DataView(out.buffer);
  let at = 0;
  return {
    out,
    bytes(b: Uint8Array) {
      out.set(b, at);
      at += b.length;
    },
    u8(n: number) {
      out[at++] = n;
    },
    u32(n: number) {
      view.setUint32(at, n, true);
      at += 4;
    },
    u64(n: bigint) {
      view.setBigUint64(at, n, true);
      at += 8;
    },
    i64(n: bigint) {
      view.setBigInt64(at, n, true);
      at += 8;
    },
  };
}

/** A spot price: the tag, the program, the trader, the token, buy or sell, the decimals, the price, the trade number and the expiry. */
export function buildSpotMessage(q: SpotFields): Uint8Array {
  if (!Number.isInteger(q.decimals) || q.decimals < 0 || q.decimals > 18) throw new Error("The token's decimals are not usable.");
  const w = writer(SPOT_MESSAGE_LENGTH);
  w.bytes(SPOT_DOMAIN);
  w.bytes(key("The program", q.programId));
  w.bytes(key("The trader", q.trader));
  w.bytes(key("The token", q.token));
  w.u8(q.side === "buy" ? 0 : 1);
  w.u8(q.decimals);
  w.u64(q.price);
  w.u64(q.tradeNumber);
  w.i64(q.expiresAt);
  return w.out;
}

/** A perp price: the tag, the program, the trader, the market, the action, the fill, mark and oracle prices, the funding rate, the market's limits, the number and the expiry. */
export function buildPerpMessage(q: PerpFields): Uint8Array {
  const w = writer(PERP_MESSAGE_LENGTH);
  w.bytes(PERP_DOMAIN);
  w.bytes(key("The program", q.programId));
  w.bytes(key("The trader", q.trader));
  w.bytes(marketBytes(q.market));
  w.u8(PERP_ACTION_BYTE[q.action]);
  w.u64(q.fillPx);
  w.u64(q.markPx);
  w.u64(q.oraclePx);
  w.i64(q.fundingHourly);
  w.u8(q.maxLeverage);
  w.u8(q.szDecimals);
  w.u32(q.feePpm);
  w.u64(q.number);
  w.i64(q.expiresAt);
  return w.out;
}

export interface ClaimFields {
  programId: string;
  /** The wallet that receives the test SOL. */
  trader: string;
  /** When the approval stops being usable, in seconds since 1970. */
  expiresAt: bigint;
}

export interface PredictFields {
  programId: string;
  trader: string;
  /** The app's number for the question. */
  market: bigint;
  side: "yes" | "no";
  action: PaperSide;
  /** Dollars for one share, with 6 decimals. */
  price: bigint;
  tradeNumber: bigint;
  expiresAt: bigint;
}

/** How a question came out: a side won, or it was called off and each share pays half. */
export type Outcome = "yes" | "no" | "void";
export const OUTCOME_BYTE: Record<Outcome, number> = { yes: 0, no: 1, void: 2 };

const PREDICT_DOMAIN = new TextEncoder().encode("stryke-demo-predict-v1");
const RESULT_DOMAIN = new TextEncoder().encode("stryke-demo-result-v1");
export const PREDICT_MESSAGE_LENGTH = 120;
export const RESULT_MESSAGE_LENGTH = 102;

/** A prediction price: the tag, the program, the trader, the question, the side, buy or sell, the price, the trade number and the expiry. */
export function buildPredictMessage(q: PredictFields): Uint8Array {
  const w = writer(PREDICT_MESSAGE_LENGTH);
  w.bytes(PREDICT_DOMAIN);
  w.bytes(key("The program", q.programId));
  w.bytes(key("The trader", q.trader));
  w.u64(q.market);
  w.u8(q.side === "yes" ? 0 : 1);
  w.u8(q.action === "buy" ? 0 : 1);
  w.u64(q.price);
  w.u64(q.tradeNumber);
  w.i64(q.expiresAt);
  return w.out;
}

/** A question's result for one wallet: the tag, the program, the trader, the question, the outcome and the expiry. */
export function buildResultMessage(q: { programId: string; trader: string; market: bigint; outcome: Outcome; expiresAt: bigint }): Uint8Array {
  const w = writer(RESULT_MESSAGE_LENGTH);
  w.bytes(RESULT_DOMAIN);
  w.bytes(key("The program", q.programId));
  w.bytes(key("The trader", q.trader));
  w.u64(q.market);
  w.u8(OUTCOME_BYTE[q.outcome]);
  w.i64(q.expiresAt);
  return w.out;
}

const CLAIM_DOMAIN = new TextEncoder().encode("replay-paper-claim-v1");
export const CLAIM_MESSAGE_LENGTH = 93;

/** The bytes the server signs to approve one wallet's claim of test SOL: its own tag and length, so it can never be taken for a price. */
export function buildClaimMessage(c: ClaimFields): Uint8Array {
  const out = new Uint8Array(CLAIM_MESSAGE_LENGTH);
  out.set(CLAIM_DOMAIN, 0);
  out.set(key("The program", c.programId), 21);
  out.set(key("The wallet", c.trader), 53);
  new DataView(out.buffer).setBigInt64(85, c.expiresAt, true);
  return out;
}
