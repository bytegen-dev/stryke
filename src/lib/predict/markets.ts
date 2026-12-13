import { PREDICT_DEFS } from "./defs.ts";
import { depthAt, openPool, type Pool } from "./pmamm.ts";

/** A yes/no market on a crypto question. The words of a question are data, kept as they were written. */
export interface PredictMarket {
  id: string;
  question: string;
  /** What the question is about: a coin or a protocol, for the mark beside it. */
  subject: string;
  category: "crypto" | "politics" | "sports" | "other";
  /** Set when the question is one name in a bigger one: its event, and this name. */
  group?: { id: string; title: string; option: string };
  /** A picture for the question, when its source has one. */
  image?: string;
  /** Where the question and its odds come from, with that market's own chance of YES now. */
  source?: { name: string; url: string; chance: number };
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
  /** Where the market is on the chain, when it is traded there; without it the market is practice only. */
  chain?: { address: string; yesMint: string; noMint: string; vault: string; poolYes: string; poolNo: string; collateral: string };
}

const day = 86_400;

/** The markets shown while the on-chain ones cannot be read (or have not been opened yet): the same questions, as practice. */
export const SAMPLE_MARKETS: PredictMarket[] = PREDICT_DEFS;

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
