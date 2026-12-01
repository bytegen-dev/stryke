import { shortMint } from "../format.ts";

export const MAX_NAME_LENGTH = 40;

/** A name as it is kept: spaces trimmed and squeezed, control characters dropped, cut to 40 characters. */
export function cleanWalletName(raw: string): string {
  return raw.replace(/[\u0000-\u001f\u007f]/g, " ").replace(/\s+/g, " ").trim().slice(0, MAX_NAME_LENGTH).trim();
}

/** What to call a wallet on screen: the person's name for it, or the shortened address. */
export const walletLabel = (w: { name?: string; wallet: string }): string => (w.name ? w.name : shortMint(w.wallet));
