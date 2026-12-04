import type { OpenOrder, Trim } from "./paper.ts";

/**
 * Paper perps actions signed by an EVM wallet. Each paper perps account belongs to one EVM wallet of the person's (a Privy one), and every open, close, change of stop or
 * take-profit, and reset is a text message that wallet signs. The message is rebuilt here from what was sent, so the server checks the very order the wallet approved.
 * Pure: the address a signature was made by is worked out by the caller (`recover`), so this can be tested without a wallet.
 */

/** What a person can ask of their paper perps account. */
export type PerpAction =
  | ({ action: "open" } & OpenOrder)
  | { action: "close"; id: string; fraction: number }
  | { action: "exits"; id: string; stopPx?: number | null; trims?: Trim[] | null }
  | { action: "reset" };

/** How long a signed action stays good, in seconds: long enough for a slow approval, short enough that an old one cannot be sent again later. */
export const SIGN_WINDOW_S = 120;
/** How many of the last nonces an account keeps, so the same signed action cannot be sent twice inside the window. */
export const KEEP_NONCES = 200;

/** Reads what the page sent as an action, or null when it is not one. Numbers are checked again by the engine. */
export function parseAction(body: unknown): PerpAction | null {
  const b = body as Record<string, unknown> | null;
  if (!b || typeof b !== "object") return null;
  const id = typeof b.id === "string" && b.id.length <= 40 ? b.id : null;
  const trims = Array.isArray(b.trims) ? (b.trims as Trim[]) : b.trims === null ? null : undefined;
  const stopPx = typeof b.stopPx === "number" ? b.stopPx : b.stopPx === null ? null : undefined;
  switch (b.action) {
    case "open":
      if (typeof b.market !== "string" || (b.side !== "long" && b.side !== "short") || typeof b.margin !== "number" || typeof b.leverage !== "number") return null;
      return { action: "open", market: b.market, side: b.side, margin: b.margin, leverage: b.leverage, stopPx, trims };
    case "close":
      return id && typeof b.fraction === "number" ? { action: "close", id, fraction: b.fraction } : null;
    case "exits":
      return id ? { action: "exits", id, stopPx, trims } : null;
    case "reset":
      return { action: "reset" };
    default:
      return null;
  }
}

/** An EVM address, as text. */
export const isEvmAddress = (a: unknown): a is string => typeof a === "string" && /^0x[0-9a-fA-F]{40}$/.test(a);

/** The key a wallet's paper perps account is kept under: the account's own id for the one from before accounts were per wallet, otherwise the account and the wallet. */
export const ledgerKey = (accountId: string, wallet: string | null): string => (wallet ? `${accountId}:${wallet.toLowerCase()}` : accountId);

/** One line saying what the action does, in a trader's words, shown in the wallet's signing window. */
export function describeAction(a: PerpAction): string {
  switch (a.action) {
    case "open":
      return `Open a ${a.side} on ${a.market}: ${a.margin} USDC at ${a.leverage}x`;
    case "close":
      return a.fraction >= 1 ? "Close a position" : `Close ${Math.round(a.fraction * 100)}% of a position`;
    case "exits":
      return "Change a position's stop and take-profit";
    case "reset":
      return "Reset paper perps to the starting balance";
  }
}

/** The text the wallet signs for an action. The order itself is in it, so a signature cannot be moved to another order. */
export function perpMessage(a: PerpAction, wallet: string, time: number, nonce: string): string {
  return ["Stryke paper perps", "", describeAction(a), "", "Paper trading: no real money moves and nothing is sent to Hyperliquid.", "", `Wallet: ${wallet.toLowerCase()}`, `Time: ${new Date(time * 1000).toISOString()}`, `Nonce: ${nonce}`, `Order: ${JSON.stringify(a)}`].join("\n");
}

export type SignedCheck = { ok: true; action: PerpAction; wallet: string; nonce: string } | { ok: false; error: string };

/**
 * Checks a signed action as the page sent it: { ...action, wallet, time, nonce, signature }. It must be recent, and the signature must be the wallet's over the message
 * rebuilt from the action. (That the nonce was not used before is checked where the account is changed, in the same step.)
 */
export async function checkSigned(body: unknown, now: number, recover: (message: string, signature: `0x${string}`) => Promise<string>): Promise<SignedCheck> {
  const action = parseAction(body);
  if (!action) return { ok: false, error: "That order isn't complete." };
  const b = body as Record<string, unknown>;
  if (!isEvmAddress(b.wallet) || typeof b.time !== "number" || typeof b.nonce !== "string" || !/^[0-9a-zA-Z]{8,64}$/.test(b.nonce) || typeof b.signature !== "string" || !/^0x[0-9a-fA-F]+$/.test(b.signature)) {
    return { ok: false, error: "Sign the order with your wallet, then try again." };
  }
  if (Math.abs(now - b.time) > SIGN_WINDOW_S) return { ok: false, error: "That signature has expired. Place the order again." };
  let signer: string;
  try {
    signer = await recover(perpMessage(action, b.wallet, b.time, b.nonce), b.signature as `0x${string}`);
  } catch {
    return { ok: false, error: "That signature isn't valid. Place the order again." };
  }
  if (signer.toLowerCase() !== b.wallet.toLowerCase()) return { ok: false, error: "That signature isn't from this wallet. Place the order again." };
  return { ok: true, action, wallet: b.wallet.toLowerCase(), nonce: b.nonce };
}
