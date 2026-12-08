/**
 * What Jupiter's pool shows about a market, read from the market's custody account on the chain. Jupiter publishes no 24-hour volume or funding rate for it, so the page
 * shows what the chain does hold: the size open on each side, and how much of the pool's stock of the token is lent out to traders.
 */
export interface JupStats {
  /** The size of all long positions, in dollars. */
  longUsd: number;
  /** The size of all short positions, in dollars. */
  shortUsd: number;
  /** The share of the pool's stock of this token that is lent out to long traders, 0 to 1. */
  utilization: number;
}

/** Byte positions in a custody account (after Anchor's eight-byte header): the token's decimals, and the pool's assets: owned, locked, and the size of all shorts. */
const AT = { decimals: 104, owned: 222, locked: 230, shorts: 246, end: 254 } as const;

/** The stats in one custody account's bytes, with the token's price: locked tokens are what longs are paid from, so they stand for the longs' size. Null for an account too short to be one. */
export function parseCustody(data: Uint8Array, price: number): JupStats | null {
  if (data.length < AT.end || !(price > 0)) return null;
  const b = Buffer.from(data);
  const unit = 10 ** b[AT.decimals];
  const owned = Number(b.readBigUInt64LE(AT.owned)) / unit;
  const locked = Number(b.readBigUInt64LE(AT.locked)) / unit;
  const shortUsd = Number(b.readBigUInt64LE(AT.shorts)) / 1e6;
  return { longUsd: locked * price, shortUsd, utilization: owned > 0 ? Math.min(1, locked / owned) : 0 };
}
