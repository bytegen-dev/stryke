/**
 * pm-AMM (Paradigm, Moallemi and Robinson): the pool for a yes/no market. The pool holds `x` YES and `y` NO tokens and keeps
 *   (y - x) * Phi((y - x) / L) + L * phi((y - x) / L) - y = 0
 * where Phi and phi are the normal curve's cumulative and density and L is the depth. The price of YES is Phi((y - x) / L). Depth shrinks as the market nears
 * its end (L * sqrt(time left)), which is what keeps the pool from being drained by people who already know the answer.
 */

const SQRT_2PI = Math.sqrt(2 * Math.PI);

export const pdf = (z: number) => Math.exp(-0.5 * z * z) / SQRT_2PI;

/** The normal curve's cumulative (Abramowitz and Stegun 7.1.26, good to about 1e-7). */
export function cdf(z: number): number {
  const s = z < 0 ? -1 : 1;
  const a = Math.abs(z) / Math.SQRT2;
  const t = 1 / (1 + 0.3275911 * a);
  const poly = t * (0.254829592 + t * (-0.284496736 + t * (1.421413741 + t * (-1.453152027 + t * 1.061405429))));
  return 0.5 * (1 + s * (1 - poly * Math.exp(-a * a)));
}

/** How far a pool is from the curve: zero when it sits on it. */
const gap = (x: number, y: number, L: number) => {
  const d = (y - x) / L;
  return (y - x) * cdf(d) + L * pdf(d) - y;
};

export interface Pool {
  /** YES tokens in the pool. */
  yes: number;
  /** NO tokens in the pool. */
  no: number;
  /** Depth. */
  L: number;
}

/** The chance the market gives YES, 0 to 1. */
export const priceYes = ({ yes, no, L }: Pool) => cdf((no - yes) / L);

/** The pool a market opens with at a given chance of YES: with d the point on the normal curve for that chance, the reserves on the curve are y = L (d Phi(d) + phi(d)) and x = y - L d. */
export function openPool(L: number, chance: number): Pool {
  const d = quantile(Math.min(0.99, Math.max(0.01, chance)));
  const no = L * (d * cdf(d) + pdf(d));
  return { yes: no - L * d, no, L };
}

/** The point on the normal curve with this cumulative, by bisection. */
function quantile(p: number): number {
  let lo = -8;
  let hi = 8;
  for (let i = 0; i < 60; i++) {
    const mid = (lo + hi) / 2;
    if (cdf(mid) < p) lo = mid; else hi = mid;
  }
  return (lo + hi) / 2;
}

/** The depth left at a moment: `L0` shrinks with the square root of the time left until the end. */
export function depthAt(L0: number, start: number, end: number, now: number): number {
  const total = Math.max(1, end - start);
  const left = Math.min(total, Math.max(0, end - now));
  return L0 * Math.sqrt(left / total);
}

export interface Quote {
  /** Tokens received. */
  shares: number;
  /** What one token cost on average, 0 to 1. */
  avgPrice: number;
  /** The chance of YES after the trade. */
  after: number;
  /** How far the chance moved, in points of 0 to 1. */
  impact: number;
  /** What the shares pay if the side wins ($1 each). */
  payout: number;
}

/**
 * What buying `side` for `spend` dollars gives. The buyer mints `spend` YES and `spend` NO tokens, keeps those of their side and sells the other side into the pool for
 * more of their own: the pool takes in the tokens of the side given up and hands out tokens of the side wanted, until it is back on the curve.
 */
export function quoteBuy(pool: Pool, side: "yes" | "no", spend: number): Quote {
  const before = priceYes(pool);
  if (!(spend > 0)) return { shares: 0, avgPrice: side === "yes" ? before : 1 - before, after: before, impact: 0, payout: 0 };
  const { L } = pool;
  const want = side === "yes" ? pool.yes : pool.no;
  const give = side === "yes" ? pool.no : pool.yes;
  const ok = (out: number) => {
    const x = side === "yes" ? want - out : give + spend;
    const y = side === "yes" ? give + spend : want - out;
    return gap(x, y, L);
  };
  // The pool pays out up to all it holds of the wanted token; find the amount that puts it back on the curve.
  let lo = 0;
  let hi = want * (1 - 1e-9);
  const sign = Math.sign(ok(lo)) || 1;
  for (let i = 0; i < 80; i++) {
    const mid = (lo + hi) / 2;
    if (Math.sign(ok(mid)) === sign) lo = mid; else hi = mid;
  }
  const out = (lo + hi) / 2;
  const shares = spend + out;
  const next: Pool = side === "yes" ? { yes: want - out, no: give + spend, L } : { yes: give + spend, no: want - out, L };
  const after = priceYes(next);
  return { shares, avgPrice: spend / shares, after, impact: Math.abs(after - before), payout: shares };
}

/** Applies a buy to the pool, giving the pool after it. */
export function applyBuy(pool: Pool, side: "yes" | "no", spend: number): Pool {
  const q = quoteBuy(pool, side, spend);
  const out = q.shares - spend;
  return side === "yes" ? { ...pool, yes: pool.yes - out, no: pool.no + spend } : { ...pool, yes: pool.yes + spend, no: pool.no - out };
}

export interface SellQuote {
  /** Dollars received. */
  proceeds: number;
  /** The chance of YES after the trade. */
  after: number;
  impact: number;
  /** What one share fetched on average, 0 to 1. */
  avgPrice: number;
}

/**
 * What selling `shares` of `side` gives. The seller hands some of them to the pool for tokens of the other side, until they hold as many of each as they can pair up,
 * then redeems the pairs for a dollar each.
 */
export function quoteSell(pool: Pool, side: "yes" | "no", shares: number): SellQuote {
  const before = priceYes(pool);
  if (!(shares > 0)) return { proceeds: 0, after: before, impact: 0, avgPrice: side === "yes" ? before : 1 - before };
  const { L } = pool;
  const mine = side === "yes" ? pool.yes : pool.no;
  const other = side === "yes" ? pool.no : pool.yes;
  // The seller gives `u` of their side and gets `shares - u` of the other, so they end with that many pairs.
  const f = (u: number) => {
    const v = shares - u;
    const x = side === "yes" ? mine + u : other - v;
    const y = side === "yes" ? other - v : mine + u;
    return gap(x, y, L);
  };
  const cap = Math.min(shares, other > 0 ? shares : 0);
  let lo = 0;
  let hi = cap;
  const sign = Math.sign(f(lo)) || 1;
  for (let i = 0; i < 80; i++) {
    const mid = (lo + hi) / 2;
    if (Math.sign(f(mid)) === sign) lo = mid; else hi = mid;
  }
  const u = (lo + hi) / 2;
  const proceeds = shares - u;
  const next: Pool = side === "yes" ? { yes: mine + u, no: other - proceeds, L } : { yes: other - proceeds, no: mine + u, L };
  const after = priceYes(next);
  return { proceeds, after, impact: Math.abs(after - before), avgPrice: proceeds / shares };
}
