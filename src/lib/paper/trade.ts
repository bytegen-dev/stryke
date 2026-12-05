/**
 * A spot trade's maths, the same as the program's (anchor/programs/paper-trading/src/engine.rs): a price is dollars for one whole token with 12 decimals, an amount is in
 * the token's smallest unit, money is dollars with 6 decimals, a buy rounds its cost up and a sell rounds its proceeds down. Whole numbers only (bigint), so nothing here
 * drifts from the chain.
 */

const scale = (decimals: number): bigint => 10n ** BigInt(decimals);
/** A price has 12 decimals and money 6: 6 come off. */
const PRICE_TO_USD = 1_000_000n;

/** What `tokenAmount` costs to buy at the price, in dollars with 6 decimals, rounded up. */
export function buyCost(tokenAmount: bigint, price: bigint, decimals: number): bigint {
  const s = scale(decimals) * PRICE_TO_USD;
  return (tokenAmount * price + s - 1n) / s;
}

/** What `tokenAmount` brings when sold at the price, in dollars with 6 decimals, rounded down. */
export function sellProceeds(tokenAmount: bigint, price: bigint, decimals: number): bigint {
  return (tokenAmount * price) / (scale(decimals) * PRICE_TO_USD);
}

/** The most tokens (smallest unit) that `spend` dollars (6 decimals) buys at the price: what it costs is never more than what was meant to be spent. */
export function tokensForSpend(spend: bigint, price: bigint, decimals: number): bigint {
  return price > 0n ? (spend * scale(decimals) * PRICE_TO_USD) / price : 0n;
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
