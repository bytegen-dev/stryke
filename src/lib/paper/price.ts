import { LAMPORTS_PER_SOL } from "./program.ts";

/**
 * Paper lamports for one whole token, from the token's dollar price and SOL's. Null when either is missing or not a usable number, or when the token would be worth less
 * than one lamport (the program refuses a price of zero). Rounded to the nearest lamport.
 */
export function priceInLamports(tokenUsd: number | null | undefined, solUsd: number | null | undefined): bigint | null {
  if (!tokenUsd || !solUsd || !Number.isFinite(tokenUsd) || !Number.isFinite(solUsd) || tokenUsd <= 0 || solUsd <= 0) return null;
  const lamports = Math.round((tokenUsd / solUsd) * LAMPORTS_PER_SOL);
  return Number.isSafeInteger(lamports) && lamports >= 1 ? BigInt(lamports) : null;
}

/** pUSD for one whole token, with nine decimals, from its dollar price. Null when it is missing, not a usable number, or worth less than the smallest unit. */
export function priceInUsdUnits(tokenUsd: number | null | undefined): bigint | null {
  if (!tokenUsd || !Number.isFinite(tokenUsd) || tokenUsd <= 0) return null;
  const units = Math.round(tokenUsd * LAMPORTS_PER_SOL);
  return Number.isSafeInteger(units) && units >= 1 ? BigInt(units) : null;
}

/** A token's decimals, from its mint account's data (base64): the byte at position 44 of both token programs. Null when it does not look like a mint. */
export function decimalsFromMintAccount(base64: string | null | undefined): number | null {
  if (!base64) return null;
  const bytes = Buffer.from(base64, "base64");
  const d = bytes[44];
  return bytes.length >= 82 && d !== undefined && d <= 18 ? d : null;
}
