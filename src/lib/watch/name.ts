import { shortMint } from "../format.ts";

export const MAX_NAME_LENGTH = 40;

/** A name as it is kept: spaces trimmed and squeezed, control characters dropped, cut to 40 characters. */
export function cleanWalletName(raw: string): string {
  return raw.replace(/[\u0000-\u001f\u007f]/g, " ").replace(/\s+/g, " ").trim().slice(0, MAX_NAME_LENGTH).trim();
}

/** What to call a wallet on screen: the person's name for it, or the shortened address. */
export const walletLabel = (w: { name?: string; wallet: string }): string => (w.name ? w.name : shortMint(w.wallet));

/** The name a wallet gets when the person connects it: "My wallet", then "My wallet 2", and so on, skipping any number already in use. */
export function nextConnectedName(taken: string[]): string {
  const used = new Set(taken);
  if (!used.has("My wallet")) return "My wallet";
  for (let n = 2; ; n++) if (!used.has(`My wallet ${n}`)) return `My wallet ${n}`;
}

/** The name given to the Replay wallet when it is watched. */
export const REPLAY_WALLET_NAME = "Replay wallet";

/** What a Privy wallet is called, by its kind and its place among the login's wallets of that kind: "My SOL wallet", "My SOL wallet 2", "My EVM wallet", and so on. */
export const privyWalletName = (kind: "SOL" | "EVM", n: number): string => (n <= 1 ? `My ${kind} wallet` : `My ${kind} wallet ${n}`);

/** Whether a wallet's name is one the app gave it by default rather than one the person chose, so a newer default can stand in for it. */
export const isDefaultName = (name: string): boolean => /^(My wallet( \d+)?|My (SOL|EVM) wallet( \d+)?|EVM wallet|New wallet|Imported wallet)$/.test(name);
