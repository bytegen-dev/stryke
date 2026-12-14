/**
 * A Strike Finance trade the CoTrader suggests: opening a position or closing all or part of one, on Strike's testnet (the demo) or on mainnet (real money). Like every suggestion
 * it places nothing: the person is shown it in a confirm dialog and nothing is sent to Strike until they press the button there. A CoTrader cannot place anything.
 */
export interface StrikeProposal {
  kind: "strike";
  /** Strike's testnet (practice) or mainnet (real money). */
  net: "testnet" | "mainnet";
  action: "open" | "close";
  /** Strike's symbol, for example "BTC-USD". */
  symbol: string;
  side: "long" | "short";
  /** Opening: the position's size in dollars, and the leverage. */
  sizeUsd?: number;
  leverage?: number;
  /** Closing: the share of the position to close, above 0 and at most 1. */
  fraction?: number;
}

/** What the checks need to know about a person's Strike account on one network. */
export interface StrikeState {
  /** Whether an API wallet is connected and registered. */
  ready: boolean;
  markets: Map<string, { price: number; maxLeverage: number }>;
  positions: { symbol: string; size: number; leverage?: number; entry?: number; pnl?: number; liquidation?: number }[];
  /** Their balances in dollars, when the account could be read. */
  account?: { available: number; equity: number; margin: number; unrealized: number };
  /** True when the positions could not be read, so the empty list says nothing. */
  positionsUnread?: boolean;
  /** The most one order may be worth, in dollars. */
  cap: number;
}

export const isStrikeProposal = (p: unknown): p is StrikeProposal => !!p && typeof p === "object" && (p as { kind?: unknown }).kind === "strike";

export type CleanedStrike = { ok: true; proposal: StrikeProposal } | { ok: false; error: string };

const num = (v: unknown): number | null => {
  const n = typeof v === "number" ? v : typeof v === "string" && v.trim() ? Number(v.trim().replace(/[$,]/g, "")) : NaN;
  return Number.isFinite(n) ? n : null;
};

/** A proposal from what the model sent, checked against the person's Strike account and the markets as they are now, or a plain sentence for the model saying what is wrong. Never throws. */
export function cleanStrikeProposal(input: unknown, net: "testnet" | "mainnet", s: StrikeState): CleanedStrike {
  const a = (input && typeof input === "object" ? input : {}) as Record<string, unknown>;
  if (!s.ready) return { ok: false, error: "Their Strike account isn't connected yet. Tell them to open Perps, choose Strike and connect an API wallet first." };
  const action = a.action === "open" || a.action === "close" ? a.action : null;
  if (!action) return { ok: false, error: 'action must be "open" or "close".' };
  const raw = typeof a.market === "string" ? a.market.trim().toUpperCase() : "";
  const symbol = raw.endsWith("-USD") ? raw : `${raw}-USD`;
  const m = s.markets.get(symbol);
  if (!raw || !m) return { ok: false, error: 'No such Strike market. Give its ticker, for example "BTC".' };

  if (action === "close") {
    const held = s.positions.find((p) => p.symbol === symbol && p.size !== 0);
    if (!held) return { ok: false, error: `There is no open ${raw} position on Strike to close.` };
    const pct = a.close_percent === undefined ? 100 : num(a.close_percent);
    if (pct === null || pct <= 0 || pct > 100) return { ok: false, error: "close_percent is the share to close: above 0, at most 100." };
    return { ok: true, proposal: { kind: "strike", net, action, symbol, side: held.size > 0 ? "long" : "short", fraction: Math.round(pct) / 100 || 0.01 } };
  }

  const side = a.side === "long" || a.side === "short" ? a.side : null;
  if (!side) return { ok: false, error: 'side must be "long" or "short".' };
  const sizeUsd = num(a.size_usd);
  if (sizeUsd === null || sizeUsd <= 0) return { ok: false, error: "size_usd is the position's size in dollars: a number above zero." };
  if (sizeUsd > s.cap) return { ok: false, error: `A Strike order here is at most $${s.cap}.` };
  const leverage = num(a.leverage);
  if (leverage === null || !Number.isInteger(leverage) || leverage < 1) return { ok: false, error: "leverage is a whole number, 1 or more." };
  if (leverage > m.maxLeverage) return { ok: false, error: `${raw} allows up to ${m.maxLeverage}x on Strike.` };
  return { ok: true, proposal: { kind: "strike", net, action, symbol, side, sizeUsd: Math.round(sizeUsd * 100) / 100, leverage } };
}

/** A stored Strike proposal read back, or null when it is not one. */
export function readStrikeProposal(v: unknown): StrikeProposal | null {
  if (!isStrikeProposal(v)) return null;
  const p = v as unknown as Record<string, unknown>;
  const net: StrikeProposal["net"] | null = p.net === "testnet" ? "testnet" : p.net === "mainnet" ? "mainnet" : null;
  const action: StrikeProposal["action"] | null = p.action === "open" ? "open" : p.action === "close" ? "close" : null;
  const side: StrikeProposal["side"] | null = p.side === "long" ? "long" : p.side === "short" ? "short" : null;
  if (!net || !action || !side || typeof p.symbol !== "string" || !/^[A-Z0-9]{1,16}-USD$/.test(p.symbol)) return null;
  const base = { kind: "strike" as const, net, action, symbol: p.symbol as string, side };
  if (action === "close") return typeof p.fraction === "number" && p.fraction > 0 && p.fraction <= 1 ? { ...base, fraction: p.fraction } : null;
  if (typeof p.sizeUsd !== "number" || !(p.sizeUsd > 0) || typeof p.leverage !== "number" || !Number.isInteger(p.leverage) || p.leverage < 1) return null;
  return { ...base, sizeUsd: p.sizeUsd, leverage: p.leverage };
}

/** The line that says what a proposal is, for the card: "Long BTC $500 at 10x", "Close all BTC". */
export function describeStrikeProposal(p: StrikeProposal): string {
  const coin = p.symbol.replace("-USD", "");
  if (p.action === "close") return p.fraction === 1 ? `Close all ${coin}` : `Close ${Math.round((p.fraction ?? 1) * 100)}% of ${coin}`;
  return `${p.side === "long" ? "Long" : "Short"} ${coin} $${(p.sizeUsd ?? 0).toLocaleString("en-US", { maximumFractionDigits: 2 })} at ${p.leverage}x`;
}
