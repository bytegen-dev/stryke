import type { PerpAction } from "./signed.ts";

/** How long a signed demo order stays valid, in seconds. */
export const DEMO_SIGN_SECONDS = 120;

const pct = (n: number) => `${Math.round(n * 100)}%`;

/** The order in words, for the person reading the wallet's prompt. */
export function describeAction(a: PerpAction): string {
  switch (a.action) {
    case "open":
      return `Open a ${a.side} on ${a.market}: $${a.margin} margin at ${a.leverage}x`;
    case "close":
      return `Close ${pct(a.fraction)} of your ${a.id} position`;
    case "exits":
      return `Change the stop and take-profits of your ${a.id} position`;
    case "reset":
      return "Reset the demo account to its starting balance";
  }
}

/** The text the wallet signs for a demo order. It names the order exactly, so a signature can't be used for another one; it sends no transaction and costs nothing. */
export function demoOrderMessage(a: PerpAction, nonce: string, ts: number): string {
  return ["Confirm a Stryke CoTrader demo order (Jupiter)", "", describeAction(a), "", `Order: ${JSON.stringify(a)}`, `Nonce: ${nonce}`, `At: ${ts}`, "", "This is a demo order. It sends no transaction and costs nothing."].join("\n");
}
