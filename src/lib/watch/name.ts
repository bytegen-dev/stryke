import { shortMint } from "../format.ts";

export const MAX_NAME_LENGTH = 40;

/** A name as it is kept: spaces trimmed and squeezed, control characters dropped, cut to 40 characters. */
export function cleanWalletName(raw: string): string {
  return raw.replace(/[\u0000-\u001f\u007f]/g, " ").replace(/\s+/g, " ").trim().slice(0, MAX_NAME_LENGTH).trim();
}

/** What to call a wallet on screen: the person's name for it, or the shortened address. */
export const walletLabel = (w: { name?: string; wallet: string }): string => (w.name ? w.name : shortMint(w.wallet));

/** The name a wallet gets when the person connects it: "Connected wallet", then "Connected wallet 2", and so on, skipping any number already in use. */
export function nextConnectedName(taken: string[]): string {
  const used = new Set(taken);
  if (!used.has("Connected wallet")) return "Connected wallet";
  for (let n = 2; ; n++) if (!used.has(`Connected wallet ${n}`)) return `Connected wallet ${n}`;
}

/** The name given to the Replay wallet when it is watched. */
export const REPLAY_WALLET_NAME = "Replay wallet";
