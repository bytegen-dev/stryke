import { decodeBase58 } from "../base58.ts";
import type { PaperBook } from "./book.ts";

export type PaperSide = "buy" | "sell";

export interface QuoteFields {
  /** Which paper account it is for: each signs under its own tag. Paper SOL when not given. */
  book?: PaperBook;
  /** The program that will check it. */
  programId: string;
  /** The wallet that trades. */
  trader: string;
  /** The token's mainnet mint (paper SOL), or its token key (pUSD, see book.ts): the price comes from mainnet, and nothing on devnet is read at this address. */
  mint: string;
  side: PaperSide;
  decimals: number;
  /** Paper lamports for one whole token. */
  priceLamports: bigint;
  /** The trader's trade number this price is for. It works once, for that trade. */
  tradeNumber: bigint;
  /** When the price stops being usable, in seconds since 1970. */
  expiresAt: bigint;
}

const DOMAIN = new TextEncoder().encode("replay-paper-quote-v1");
/** The pUSD account's tag: the same length as paper SOL's, so the rest of the message is laid out the same. */
const USD_DOMAIN = new TextEncoder().encode("replay-paper-usd-q-v1");
export const MESSAGE_LENGTH = 143;

function key(name: string, value: string): Uint8Array {
  const bytes = decodeBase58(value);
  if (bytes?.length !== 32) throw new Error(`${name} is not an address.`);
  return bytes;
}

/**
 * The exact bytes the program expects the price signer to have signed (anchor/programs/paper-trading/src/quote.rs, `message_for`): the book's tag, the program, the trader, the
 * token, buy or sell, the decimals, the price, the trade number and the expiry, numbers little-endian. The program builds the same bytes from the trade it is asked
 * to make and requires an exact match, so any difference here makes the trade fail.
 */
export function buildQuoteMessage(q: QuoteFields): Uint8Array {
  if (!Number.isInteger(q.decimals) || q.decimals < 0 || q.decimals > 18) throw new Error("The token's decimals are not usable.");
  const out = new Uint8Array(MESSAGE_LENGTH);
  const view = new DataView(out.buffer);
  let at = 0;
  const put = (bytes: Uint8Array) => {
    out.set(bytes, at);
    at += bytes.length;
  };
  put(q.book === "usd" ? USD_DOMAIN : DOMAIN);
  put(key("The program", q.programId));
  put(key("The trader", q.trader));
  put(key("The token", q.mint));
  out[at++] = q.side === "buy" ? 0 : 1;
  out[at++] = q.decimals;
  view.setBigUint64(at, q.priceLamports, true);
  at += 8;
  view.setBigUint64(at, q.tradeNumber, true);
  at += 8;
  view.setBigInt64(at, q.expiresAt, true);
  at += 8;
  return out;
}

export interface ClaimFields {
  programId: string;
  /** The wallet that receives the test SOL. */
  trader: string;
  /** When the approval stops being usable, in seconds since 1970. */
  expiresAt: bigint;
}

const CLAIM_DOMAIN = new TextEncoder().encode("replay-paper-claim-v1");
export const CLAIM_MESSAGE_LENGTH = 93;

/**
 * The exact bytes the server signs to approve one wallet's claim of test SOL (anchor/programs/paper-trading/src/quote.rs, `claim_message`): a tag, the program, the
 * wallet and the expiry. It has its own tag and length, so it can never be taken for the price of a trade.
 */
export function buildClaimMessage(c: ClaimFields): Uint8Array {
  const out = new Uint8Array(CLAIM_MESSAGE_LENGTH);
  out.set(CLAIM_DOMAIN, 0);
  out.set(key("The program", c.programId), 21);
  out.set(key("The wallet", c.trader), 53);
  new DataView(out.buffer).setBigInt64(85, c.expiresAt, true);
  return out;
}
