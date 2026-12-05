import { PRICE_SCALE } from "./program.ts";

/**
 * Dollars for one whole token (or coin), with 12 decimals, from a price in dollars. Null when it is missing, not a usable number, or worth less than the smallest unit
 * (the program refuses a price of zero).
 */
export function priceUnits(usd: number | null | undefined): bigint | null {
  if (!usd || !Number.isFinite(usd) || usd <= 0) return null;
  const units = Math.round(usd * PRICE_SCALE);
  return Number.isFinite(units) && units >= 1 ? BigInt(units) : null;
}

/** A price with 12 decimals as dollars. */
export const unitsToUsd = (units: bigint): number => Number(units) / PRICE_SCALE;

/** A token's decimals, from its mint account's data (base64): the byte at position 44 of both token programs. Null when it does not look like a mint. */
export function decimalsFromMintAccount(base64: string | null | undefined): number | null {
  if (!base64) return null;
  const bytes = Buffer.from(base64, "base64");
  const d = bytes[44];
  return bytes.length >= 82 && d !== undefined && d <= 18 ? d : null;
}
