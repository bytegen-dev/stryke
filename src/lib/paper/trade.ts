/**
 * The paper trade's maths, the same as the program's (anchor/programs/paper-trading/src/instructions/user_trade.rs): a price is paper lamports for one whole token, an amount
 * is in the token's smallest unit, a buy rounds its cost up and a sell rounds its proceeds down. Whole numbers only (bigint), so nothing here drifts from the chain.
 */

const scale = (decimals: number): bigint => 10n ** BigInt(decimals);

/** What `tokenAmount` costs to buy at the price, in lamports, rounded up. */
export function buyCost(tokenAmount: bigint, priceLamports: bigint, decimals: number): bigint {
  const s = scale(decimals);
  return (tokenAmount * priceLamports + s - 1n) / s;
}

/** What `tokenAmount` brings when sold at the price, in lamports, rounded down. */
export function sellProceeds(tokenAmount: bigint, priceLamports: bigint, decimals: number): bigint {
  return (tokenAmount * priceLamports) / scale(decimals);
}

/** The most tokens (smallest unit) that `spendLamports` buys at the price: what it costs is never more than what was meant to be spent. */
export function tokensForSpend(spendLamports: bigint, priceLamports: bigint, decimals: number): bigint {
  return priceLamports > 0n ? (spendLamports * scale(decimals)) / priceLamports : 0n;
}

/** A typed amount of whole tokens (or SOL) as the smallest unit, or null when it is not a positive amount that many decimals can hold. */
export function wholeToRaw(text: string, decimals: number): bigint | null {
  const t = text.trim();
  if (!/^\d*\.?\d*$/.test(t) || t === "" || t === ".") return null;
  const [whole, frac = ""] = t.split(".");
  if (frac.length > decimals) return null;
  const raw = BigInt(whole || "0") * scale(decimals) + BigInt(frac.padEnd(decimals, "0") || "0");
  return raw > 0n ? raw : null;
}

/** Smallest units as whole tokens, for showing. */
export const rawToWhole = (raw: bigint, decimals: number): number => Number(raw) / 10 ** decimals;

/** Smallest units as an exact decimal text (no rounding), for filling a field. */
export function rawToText(raw: bigint, decimals: number): string {
  const s = raw.toString().padStart(decimals + 1, "0");
  const whole = s.slice(0, s.length - decimals);
  const frac = s.slice(s.length - decimals).replace(/0+$/, "");
  return frac ? `${whole}.${frac}` : whole;
}
