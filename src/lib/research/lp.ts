/** A planner for a full-range (constant product) liquidity position: what fees would have paid against what price moves cost, over real days of volume and price. */

/** Impermanent loss against simply holding, for a price that moved to `ratio` times its start. Zero or negative: 2√r / (1 + r) − 1. */
export function impermanentLoss(ratio: number): number {
  if (!(ratio > 0) || !Number.isFinite(ratio)) return 0;
  return (2 * Math.sqrt(ratio)) / (1 + ratio) - 1;
}

/**
 * The two price ratios at which impermanent loss has eaten `feeFraction` of the position, the fees earned as a fraction of its value: [down, up]. With no fees both are 1. Null
 * when fees are 100% of the position or more (no price move can cost that much).
 */
export function breakEvenRatios(feeFraction: number): [number, number] | null {
  if (!(feeFraction >= 0) || feeFraction >= 1) return null;
  const k = 1 - feeFraction;
  const root = Math.sqrt(1 - k * k);
  const down = (1 - root) / k;
  const up = (1 + root) / k;
  return [down * down, up * up];
}

/** One day of a pool: the closing price in the quote token or dollars (the same unit throughout) and the dollars traded. */
export interface PoolDay {
  /** Seconds since 1970. */
  t: number;
  close: number;
  volumeUsd: number;
}

export interface PoolInput {
  /** The pool's name for showing, and its address. */
  name: string;
  address: string;
  /** Pool value now, in dollars. */
  tvlUsd: number;
  /** The fee a swap pays, as a fraction (0.0025 is 0.25%). */
  feeRate: number;
  /** Oldest first. */
  days: PoolDay[];
}

export interface PlanResult {
  name: string;
  address: string;
  days: number;
  /** What the dollars put in would have earned in fees, in dollars. */
  feesUsd: number;
  /** What price moves cost against holding the same two tokens, in dollars (zero or negative). */
  impermanentLossUsd: number;
  /** Fees plus impermanent loss, in dollars. */
  netUsd: number;
  /** Fees as a yearly percent of the position, if the window repeated. */
  feeAprPct: number;
  /** The price change over the window, in percent. */
  priceChangePct: number;
  /** The price moves, in percent, at which fees earned so far would just cover impermanent loss: [down, up]. Null with no fees. */
  breakEvenPct: [number, number] | null;
}

/**
 * What a position of `positionUsd` in the pool would have done over the pool's days. Fees: each day's volume times the fee rate times the position's share of the pool, using
 * today's pool value for every day (so a pool that was smaller then would have paid more). Impermanent loss: from the first close to the last. Returns null with fewer than two days
 * or no value in the pool.
 */
export function planPosition(pool: PoolInput, positionUsd: number): PlanResult | null {
  const days = pool.days.filter((d) => d.close > 0 && Number.isFinite(d.close) && d.volumeUsd >= 0 && Number.isFinite(d.volumeUsd));
  if (days.length < 2 || !(pool.tvlUsd > 0) || !(positionUsd > 0)) return null;
  const share = positionUsd / (pool.tvlUsd + positionUsd);
  const feesUsd = days.reduce((s, d) => s + d.volumeUsd * pool.feeRate * share, 0);
  const ratio = days[days.length - 1].close / days[0].close;
  const impermanentLossUsd = impermanentLoss(ratio) * positionUsd;
  const span = (days[days.length - 1].t - days[0].t) / 86_400 + 1;
  const be = breakEvenRatios(feesUsd / positionUsd);
  return {
    name: pool.name,
    address: pool.address,
    days: days.length,
    feesUsd,
    impermanentLossUsd,
    netUsd: feesUsd + impermanentLossUsd,
    feeAprPct: (feesUsd / positionUsd) * (365 / span) * 100,
    priceChangePct: (ratio - 1) * 100,
    breakEvenPct: be ? [(be[0] - 1) * 100, (be[1] - 1) * 100] : null,
  };
}

/** A fee rate from a pool's name, such as "SOL / USDC 0.25%": the percent as a fraction. Null when the name carries none. */
export function feeFromName(name: string): number | null {
  const m = /(\d+(?:\.\d+)?)\s*%/.exec(name);
  const v = m ? Number(m[1]) / 100 : NaN;
  return Number.isFinite(v) && v > 0 && v < 0.1 ? v : null;
}
