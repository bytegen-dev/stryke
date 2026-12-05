import type { PerpMarket } from "../perps/markets.ts";
import { MIN_NOTIONAL, PAPER_PERPS_START, type Side } from "../perps/paper.ts";

/**
 * A demo perps trade the CoTrader suggests: opening (or adding to) a position, or closing all or part of one. Like a demo spot trade it is only a suggestion: the person
 * reviews it in the order dialog, filled in, at the price of that moment, and nothing happens until they press the button there. A CoTrader cannot place anything.
 */
export interface PerpProposal {
  kind: "perp";
  /** A real order on the person's Hyperliquid account (the Perps screen), not a demo one. Still only placed when they press the button. */
  live?: boolean;
  action: "open" | "close";
  /** Hyperliquid's name for the market ("BTC", "xyz:TSLA"). */
  market: string;
  /** What a trader calls it, for showing. */
  symbol: string;
  side: Side;
  /** Opening: dollars put in as margin (demo dollars, or USDC live), and the leverage. */
  margin?: number;
  leverage?: number;
  /** Opening: a stop loss and a take profit, as prices. */
  stopPx?: number | null;
  takePx?: number | null;
  /** Closing: the share of the position to close, above 0 and at most 1. */
  fraction?: number;
}

/** A position as the proposal checks see it. */
export interface HeldPerp {
  market: string;
  side: Side;
  leverage: number;
}

export type CleanedPerp = { ok: true; proposal: PerpProposal } | { ok: false; error: string };

const number = (v: unknown): number | null => {
  const n = typeof v === "number" ? v : typeof v === "string" && v.trim() ? Number(v.trim().replace(/[$,]/g, "")) : NaN;
  return Number.isFinite(n) ? n : null;
};

/** The market a name or ticker means: Hyperliquid's own list first, so "BTC" is the BTC perp and not a market of the same ticker on another exchange. */
export function findMarket(markets: Map<string, PerpMarket>, name: string): PerpMarket | null {
  const q = name.trim();
  if (!q) return null;
  const exact = markets.get(q) ?? markets.get(q.toUpperCase());
  if (exact) return exact;
  const lower = q.toLowerCase();
  const all = [...markets.values()].filter((m) => m.symbol.toLowerCase() === lower || m.name.toLowerCase() === lower);
  return all.find((m) => m.dex === "") ?? all[0] ?? null;
}

/**
 * A perps proposal from what the model sent, checked against the markets and the positions open now, or a plain sentence for the model saying what is wrong. The order dialog
 * and the server check it all again at the moment it is placed. Never throws.
 */
export function cleanPerpProposal(input: unknown, markets: Map<string, PerpMarket>, held: HeldPerp[], live?: { available: number }): CleanedPerp {
  const a = (input && typeof input === "object" ? input : {}) as Record<string, unknown>;
  const action = a.action === "open" || a.action === "close" ? a.action : null;
  if (!action) return { ok: false, error: 'action must be "open" or "close".' };
  const m = typeof a.market === "string" ? findMarket(markets, a.market) : null;
  if (!m) return { ok: false, error: `No such market. Give its name as ${live ? "get_perps" : "get_paper_perps"} shows it, for example "BTC".` };
  if (live && (m.dex !== "" || typeof m.asset !== "number")) return { ok: false, error: `${m.symbol} trades in demo only for now: live perps are Hyperliquid's own crypto markets.` };
  const tag = live ? { live: true as const } : {};
  const position = held.find((p) => p.market === m.name);

  if (action === "close") {
    if (!position) return { ok: false, error: `There is no open ${m.symbol} position to close.` };
    const pct = a.close_percent === undefined ? 100 : number(a.close_percent);
    if (pct === null || pct <= 0 || pct > 100) return { ok: false, error: "close_percent is the share to close: above 0, at most 100." };
    return { ok: true, proposal: { kind: "perp", ...tag, action, market: m.name, symbol: m.symbol, side: position.side, fraction: Math.round(pct) / 100 || 0.01 } };
  }

  const side = a.side === "long" || a.side === "short" ? a.side : null;
  if (!side) return { ok: false, error: 'side must be "long" or "short".' };
  const margin = number(a.margin_usdc);
  if (margin === null || margin <= 0) return { ok: false, error: `margin_usdc is the ${live ? "USDC" : "demo dollars"} to put in: a number above zero.` };
  if (live && margin > live.available) return { ok: false, error: `Only ${live.available.toFixed(2)} USDC is available in their Hyperliquid account.` };
  if (!live && margin > PAPER_PERPS_START) return { ok: false, error: `A demo perps order puts in at most $${PAPER_PERPS_START.toLocaleString("en-US")}.` };
  const leverage = number(a.leverage);
  if (leverage === null || !Number.isInteger(leverage) || leverage < 1 || leverage > m.maxLeverage) return { ok: false, error: `leverage on ${m.symbol} is a whole number from 1 to ${m.maxLeverage}.` };
  if (margin * leverage < MIN_NOTIONAL) return { ok: false, error: `The position (margin times leverage) has to be at least $${MIN_NOTIONAL}.` };
  if (position && position.side !== side) return { ok: false, error: `They hold a ${m.symbol} ${position.side}. It has to be closed before going ${side}.` };
  if (position && position.leverage !== leverage) return { ok: false, error: `Their ${m.symbol} ${position.side} is at ${position.leverage}x: adding to it is at ${position.leverage}x too.` };

  // Adding to a position keeps its own stop and take profit, so none are suggested with it.
  const up = side === "long" ? 1 : -1;
  let stopPx: number | null = null;
  let takePx: number | null = null;
  if (!position && a.stop_price !== undefined && a.stop_price !== null) {
    stopPx = number(a.stop_price);
    if (stopPx === null || stopPx <= 0 || up * (stopPx - m.markPx) >= 0) return { ok: false, error: `A stop for a ${side} is a price ${side === "long" ? "below" : "above"} the current price, ${m.markPx}.` };
  }
  if (!position && a.take_profit_price !== undefined && a.take_profit_price !== null) {
    takePx = number(a.take_profit_price);
    if (takePx === null || takePx <= 0 || up * (takePx - m.markPx) <= 0) return { ok: false, error: `A take profit for a ${side} is a price ${side === "long" ? "above" : "below"} the current price, ${m.markPx}.` };
  }
  return { ok: true, proposal: { kind: "perp", ...tag, action, market: m.name, symbol: m.symbol, side, margin: Number(margin.toFixed(2)), leverage, stopPx, takePx } };
}

export const isPerpProposal = (p: unknown): p is PerpProposal => Boolean(p && typeof p === "object" && (p as { kind?: unknown }).kind === "perp");

const positive = (v: unknown): number | null => (typeof v === "number" && Number.isFinite(v) && v > 0 ? v : null);

/** A stored perps proposal read back, or null when it is not one. */
export function readPerpProposal(v: unknown): PerpProposal | null {
  if (!isPerpProposal(v)) return null;
  const p = v as unknown as Record<string, unknown>;
  const action: PerpProposal["action"] | null = p.action === "open" ? "open" : p.action === "close" ? "close" : null;
  const side: Side | null = p.side === "long" ? "long" : p.side === "short" ? "short" : null;
  if (!action || !side || typeof p.market !== "string") return null;
  const base = { kind: "perp" as const, ...(p.live === true ? { live: true as const } : {}), action, market: p.market.slice(0, 40), symbol: typeof p.symbol === "string" ? p.symbol.slice(0, 24) : p.market.slice(0, 24), side };
  if (action === "close") {
    const fraction = positive(p.fraction);
    return fraction && fraction <= 1 ? { ...base, fraction } : null;
  }
  const margin = positive(p.margin);
  const leverage = positive(p.leverage);
  if (!margin || !leverage) return null;
  return { ...base, margin, leverage, stopPx: positive(p.stopPx), takePx: positive(p.takePx) };
}

const usd = (n: number) => `$${n.toLocaleString("en-US", { maximumFractionDigits: n >= 1000 ? 0 : 2 })}`;
const price = (n: number) => `$${n.toLocaleString("en-US", { maximumSignificantDigits: 6 })}`;

/** The line that says what it is, for the card: "Long BTC 5x with $100", "Close half your ETH short". */
export function describePerpProposal(p: PerpProposal): string {
  if (p.action === "close") {
    const f = p.fraction ?? 1;
    return `Close ${f >= 1 ? "your" : f === 0.5 ? "half your" : `${Math.round(f * 100)}% of your`} ${p.symbol} ${p.side}${p.live ? " on Hyperliquid" : ""}`;
  }
  return `${p.side === "long" ? "Long" : "Short"} ${p.symbol} ${p.leverage}x with ${usd(p.margin ?? 0)}${p.live ? " on Hyperliquid" : ""}`;
}

/** The stop and take profit, when there are any, for the card's second line: "Stop $90,000 · Take profit $110,000". */
export function perpExitsLine(p: PerpProposal): string {
  return [p.stopPx ? `Stop ${price(p.stopPx)}` : "", p.takePx ? `Take profit ${price(p.takePx)}` : ""].filter(Boolean).join(" · ");
}

/** What the CoTrader says once a perps trade it suggested has been made. A close says what it came to, when that is known: `pnl` in dollars on `margin` put in. */
export function perpDoneMessage(p: PerpProposal, result?: { pnl: number; margin: number } | null): string {
  if (p.action === "close") {
    const what = `${p.fraction !== undefined && p.fraction < 1 ? `closed ${Math.round(p.fraction * 100)}% of` : "closed"} your ${p.symbol} ${p.side}`;
    const made = result && result.margin > 0 ? ` for ${result.pnl >= 0 ? "+" : "-"}${usd(Math.abs(result.pnl))} (${result.pnl >= 0 ? "+" : ""}${((result.pnl / result.margin) * 100).toFixed(1)}% on margin)` : "";
    return `Done: ${what}${made}, in your ${p.live ? "Hyperliquid account" : "demo account"}. ${made ? "Your P&L card is below, to share if you like." : "Anything else?"}`;
  }
  return `Done: ${p.side === "long" ? "longed" : "shorted"} ${p.symbol} at ${p.leverage}x with ${usd(p.margin ?? 0)}${p.live ? " on Hyperliquid" : " of demo dollars"}. Anything else?`;
}
