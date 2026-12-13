import { MIN_ORDER_USD, type LiveEvent } from "../predict/live.ts";
import { stateOf, type PredictMarket } from "../predict/markets.ts";

/**
 * A prediction market trade the CoTrader suggests: buying YES or NO in one market with an amount of demo dollars. Like every suggestion it places nothing: the person reviews it in the
 * trade box, filled in, at the price of that moment, and nothing happens until they press the button there. A CoTrader cannot sign or place anything.
 */
export interface PredictProposal {
  kind: "predict";
  /** The market's id, as `get_predict_markets` shows it. */
  market: string;
  /** The question, for showing. */
  question: string;
  side: "yes" | "no";
  /** Demo dollars to spend (USDC when `live`). */
  amount: number;
  /** A real-money trade on a live Polymarket market, through Jupiter, rather than a practice one. */
  live?: boolean;
}

/** The most one suggestion may spend, in dollars. */
export const MAX_PREDICT_BUY = 10_000;

export const isPredictProposal = (p: unknown): p is PredictProposal => !!p && typeof p === "object" && (p as { kind?: unknown }).kind === "predict";

export type CleanedPredict = { ok: true; proposal: PredictProposal } | { ok: false; error: string };

/** A proposal from what the model sent, checked against the markets as they are now, or a plain sentence for the model saying what is wrong. Never throws. */
export function cleanPredictProposal(input: unknown, markets: PredictMarket[], now: number): CleanedPredict {
  const a = (input && typeof input === "object" ? input : {}) as Record<string, unknown>;
  const id = typeof a.market === "string" ? a.market.trim() : typeof a.market === "number" ? String(a.market) : "";
  const market = markets.find((m) => m.id === id);
  if (!market) return { ok: false, error: "No such market. Give its id as get_predict_markets shows it." };
  const state = stateOf(market, now);
  if (state !== "open" && state !== "soon") return { ok: false, error: "That market is closed: nothing can be bought in it." };
  const side = a.side === "yes" || a.side === "no" ? a.side : null;
  if (!side) return { ok: false, error: 'side must be "yes" or "no".' };
  const n = typeof a.amount === "number" ? a.amount : typeof a.amount === "string" ? Number(a.amount.trim().replace(/[$,]/g, "")) : NaN;
  if (!Number.isFinite(n) || n <= 0) return { ok: false, error: "amount is the dollars to spend: a number above zero." };
  if (n > MAX_PREDICT_BUY) return { ok: false, error: `A prediction market buy is at most $${MAX_PREDICT_BUY.toLocaleString("en-US")}.` };
  const amount = Math.round(n * 100) / 100;
  if (amount <= 0) return { ok: false, error: "That amount is too small." };
  return { ok: true, proposal: { kind: "predict", market: market.id, question: market.question.slice(0, 120), side, amount } };
}

/** What a saved proposal must look like to be shown again: anything else in a stored message is left out. */
export function readPredictProposal(v: unknown): PredictProposal | null {
  const p = v as Partial<PredictProposal> | null;
  if (!p || p.kind !== "predict" || typeof p.market !== "string" || p.market.length > 40 || typeof p.question !== "string") return null;
  if (p.side !== "yes" && p.side !== "no") return null;
  if (typeof p.amount !== "number" || !Number.isFinite(p.amount) || p.amount <= 0 || p.amount > MAX_PREDICT_BUY) return null;
  return { kind: "predict", market: p.market, question: p.question.slice(0, 120), side: p.side, amount: p.amount, ...(p.live === true ? { live: true } : {}) };
}

/** The line that says what a proposal is, for the card: "Buy $50 of YES". */
export function describePredictProposal(p: PredictProposal): string {
  return `Buy $${p.amount.toLocaleString("en-US", { maximumFractionDigits: 2 })} of ${p.side === "yes" ? "YES" : "NO"}${p.live ? " (real USDC)" : ""}`;
}

/** A live (real money) proposal from what the model sent, checked against the live markets as they are now and the per-order cap. Never throws. */
export function cleanLivePredictProposal(input: unknown, events: LiveEvent[], cap: number): CleanedPredict {
  const a = (input && typeof input === "object" ? input : {}) as Record<string, unknown>;
  const id = typeof a.market === "string" ? a.market.trim() : "";
  let found: { title: string; id: string } | null = null;
  for (const e of events) {
    const m = e.markets.find((x) => x.id === id);
    if (m) found = { id: m.id, title: m.title && m.title !== e.title ? `${e.title}: ${m.title}` : e.title };
  }
  if (!found) return { ok: false, error: "No such live market. Give its id as get_live_markets shows it." };
  const side = a.side === "yes" || a.side === "no" ? a.side : null;
  if (!side) return { ok: false, error: 'side must be "yes" or "no".' };
  const n = typeof a.amount === "number" ? a.amount : typeof a.amount === "string" ? Number(a.amount.trim().replace(/[$,]/g, "")) : NaN;
  if (!Number.isFinite(n) || n < MIN_ORDER_USD) return { ok: false, error: `amount is the dollars of USDC to spend: at least $${MIN_ORDER_USD}.` };
  if (n > cap) return { ok: false, error: `A live order is at most $${cap} for now.` };
  return { ok: true, proposal: { kind: "predict", market: found.id, question: found.title.slice(0, 120), side, amount: Math.round(n * 100) / 100, live: true } };
}
