import { depthAt, openPool, type Pool } from "./pmamm.ts";

/** A yes/no market on a crypto question. The words of a question are data, kept as they were written. */
export interface PredictMarket {
  id: string;
  question: string;
  /** What the question is about: a coin or a protocol, for the mark beside it. */
  subject: string;
  category: "price" | "solana" | "defi";
  /** The chance of YES now, 0 to 1. */
  chance: number;
  /** The depth the pool opened with. */
  L0: number;
  /** Start and end of the market, in seconds. */
  start: number;
  end: number;
  /** Dollars traded so far. */
  volume: number;
  traders: number;
  /** How it is decided, in the market's own words. */
  rules: string;
  /** Set once decided: the side that won. */
  winner?: "yes" | "no";
}

const day = 86_400;
const at = (iso: string) => Math.floor(Date.parse(iso) / 1000);

/** The markets shown until the on-chain ones are live. */
export const SAMPLE_MARKETS: PredictMarket[] = [
  { id: "sol-250-dec", question: "Will SOL close above $250 on 31 December?", subject: "SOL", category: "price", chance: 0.41, L0: 4000, start: at("2026-12-01T00:00:00Z"), end: at("2026-12-31T23:59:00Z"), volume: 18_420, traders: 126, rules: "Decided by the SOL/USD close on the last day of December, 23:59 UTC, from Pyth." },
  { id: "btc-100k-dec", question: "Will BTC trade above $100,000 before 31 December?", subject: "BTC", category: "price", chance: 0.63, L0: 6000, start: at("2026-11-20T00:00:00Z"), end: at("2026-12-31T23:59:00Z"), volume: 52_900, traders: 311, rules: "Yes if BTC/USD touches $100,000 at any time before the end, on Pyth's price." },
  { id: "eth-4k-dec", question: "Will ETH close above $4,000 on 20 December?", subject: "ETH", category: "price", chance: 0.28, L0: 3000, start: at("2026-12-02T00:00:00Z"), end: at("2026-12-20T23:59:00Z"), volume: 9_730, traders: 84, rules: "Decided by the ETH/USD close on 20 December, 23:59 UTC, from Pyth." },
  { id: "sol-etf-dec", question: "Will a US spot SOL ETF hold over $1B by 31 December?", subject: "SOL", category: "solana", chance: 0.34, L0: 2500, start: at("2026-11-25T00:00:00Z"), end: at("2026-12-31T23:59:00Z"), volume: 6_180, traders: 57, rules: "Decided from the combined assets reported by the ETF issuers on 31 December." },
  { id: "jup-top-dex", question: "Will Jupiter lead Solana DEX volume in December?", subject: "JUP", category: "solana", chance: 0.72, L0: 2500, start: at("2026-12-01T00:00:00Z"), end: at("2026-12-31T23:59:00Z"), volume: 4_410, traders: 49, rules: "Yes if Jupiter's aggregated volume is the highest for December on DefiLlama." },
  { id: "sol-tvl-15b", question: "Will Solana DeFi TVL pass $15B by 24 December?", subject: "SOL", category: "defi", chance: 0.22, L0: 2000, start: at("2026-12-03T00:00:00Z"), end: at("2026-12-24T23:59:00Z"), volume: 2_950, traders: 33, rules: "Yes if DefiLlama shows Solana TVL at or above $15B at the end." },
  { id: "usdc-sol-supply", question: "Will USDC on Solana top $12B by 31 December?", subject: "USDC", category: "defi", chance: 0.55, L0: 2500, start: at("2026-12-01T00:00:00Z"), end: at("2026-12-31T23:59:00Z"), volume: 3_320, traders: 41, rules: "Decided from the USDC supply on Solana reported by Circle on 31 December." },
  { id: "btc-dom-60", question: "Will Bitcoin dominance end the week above 60%?", subject: "BTC", category: "price", chance: 0.5, L0: 1500, start: at("2026-12-08T00:00:00Z"), end: at("2026-12-14T23:59:00Z"), volume: 1_280, traders: 22, rules: "Decided by CoinMarketCap's Bitcoin dominance at 23:59 UTC on 14 December." },
];

export const marketById = (id: string) => SAMPLE_MARKETS.find((m) => m.id === id) ?? null;

/** The pool of a market at a moment: opened on its chance, with the depth it has left by then. */
export function poolAt(m: PredictMarket, now: number): Pool {
  return openPool(Math.max(1, depthAt(m.L0, m.start, m.end, now)), m.chance);
}

/** Seconds left, never below zero. */
export const timeLeft = (m: PredictMarket, now: number) => Math.max(0, m.end - now);

/** How the market stands: open, ending within a day, or over. */
export function stateOf(m: PredictMarket, now: number): "open" | "soon" | "closed" | "decided" {
  if (m.winner) return "decided";
  const left = timeLeft(m, now);
  return left === 0 ? "closed" : left < day ? "soon" : "open";
}

/** A believable run of the chance up to now, the same every time: a seeded walk that ends on the chance the market has. `points` ends at `now`. */
export function chanceHistory(m: PredictMarket, now: number, points = 60): { x: number; y: number }[] {
  let seed = 0;
  for (const ch of m.id) seed = (seed * 31 + ch.charCodeAt(0)) >>> 0;
  const rand = () => ((seed = (seed * 1664525 + 1013904223) >>> 0) / 2 ** 32);
  const from = Math.min(m.start, now - day);
  const raw: number[] = [];
  let v = 0.5;
  for (let i = 0; i < points; i++) {
    v = Math.min(0.97, Math.max(0.03, v + (rand() - 0.5) * 0.08));
    raw.push(v);
  }
  // Pull the walk so it lands on today's chance, spreading the correction along the way.
  const gapToNow = m.chance - raw[points - 1];
  return raw.map((r, i) => ({ x: (from + ((now - from) * i) / (points - 1)) * 1000, y: Math.min(0.99, Math.max(0.01, r + (gapToNow * i) / (points - 1))) * 100 }));
}
