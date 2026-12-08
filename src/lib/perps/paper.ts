import type { PerpMarket } from "./markets.ts";
import { fillPrice } from "./markets.ts";

/**
 * Paper perps: practice with leverage on Hyperliquid's real markets, with paper USDC. Every fill is at the real book's price, funding is the real hourly rate, and stops and
 * liquidations are measured against the real mark price, the way Hyperliquid measures them. Nothing goes to Hyperliquid: the account lives on this server.
 *
 * It is plain logic with no network and no clock of its own (the caller passes the markets and the time), and every function returns a new account rather than changing
 * the one it was given, so each rule is tested on its own and a failed step changes nothing.
 *
 * Margin is isolated: each position has its own, and losing it cannot touch the rest of the balance. One position per market, as on Hyperliquid.
 */

/** Paper USDC a new account starts with. */
export const PAPER_PERPS_START = 10_000;
/** Hyperliquid's base taker fee: every paper order is a market order, so every one pays it. */
export const TAKER_FEE = 0.00045;
/** Hyperliquid refuses orders worth less than this, in dollars. */
export const MIN_NOTIONAL = 10;
export const MAX_POSITIONS = 20;
export const MAX_TRIMS = 4;
/** Finished trades kept, newest first. */
export const MAX_HISTORY = 200;

export type Side = "long" | "short";
export type CloseReason = "close" | "stop" | "trim" | "liquidated";

/** Take some profit at a price: `fraction` of the size the position opened with. */
export interface Trim {
  px: number;
  fraction: number;
}

export interface PerpPosition {
  id: string;
  market: string;
  symbol: string;
  side: Side;
  /** How much of the coin (or share) is held now. */
  size: number;
  /** The size it opened with: trims are shares of this. */
  sizeAtOpen: number;
  entryPx: number;
  leverage: number;
  /** The margin put in, for what is still open. */
  marginIn: number;
  /** The margin behind it now: what was put in, less funding paid (or plus funding received). */
  margin: number;
  /** The opening fee, for what is still open. */
  openFee: number;
  /** Funding paid so far for what is still open: positive is paid, negative received. */
  funding: number;
  /** Hyperliquid's maintenance margin rate for this market: half of the margin at its highest leverage. */
  maintenanceRate: number;
  stopPx: number | null;
  /** Trims still to happen, nearest first. */
  trims: Trim[];
  openedAt: number;
  /** When funding was last counted, seconds since 1970. */
  fundingAt: number;
}

export interface ClosedPerp {
  id: string;
  market: string;
  symbol: string;
  side: Side;
  size: number;
  entryPx: number;
  /** What it closed at. For a liquidation, the mark price that set it off. */
  exitPx: number;
  leverage: number;
  marginIn: number;
  /** The result after both fees and funding: what came back less what went in. */
  pnl: number;
  fees: number;
  funding: number;
  openedAt: number;
  closedAt: number;
  reason: CloseReason;
}

export interface PaperPerpsAccount {
  /** Paper USDC not behind any position. */
  balance: number;
  positions: PerpPosition[];
  /** Newest first. */
  history: ClosedPerp[];
  startedAt: number;
  /** Counts up, for position ids. */
  seq: number;
  /** The nonces of the last signed actions, newest first, so none is done twice. Absent on an account nothing has been signed for. */
  signed?: string[];
  /** The on-chain demo account's address and its count of trades, when the account is read from the chain. */
  address?: string;
  tradeCount?: bigint;
}

export type Result<T> = { ok: true; value: T } | { ok: false; error: string };
const fail = (error: string): { ok: false; error: string } => ({ ok: false, error });

const sign = (side: Side) => (side === "long" ? 1 : -1);
const roundDown = (n: number, decimals: number) => {
  const f = 10 ** decimals;
  return Math.floor(n * f + 1e-9) / f;
};
const finite = (n: unknown): n is number => typeof n === "number" && Number.isFinite(n);

export function newAccount(now: number): PaperPerpsAccount {
  return { balance: PAPER_PERPS_START, positions: [], history: [], startedAt: now, seq: 0 };
}

/** The maintenance margin rate Hyperliquid uses for a market with this highest leverage. */
export const maintenanceRateFor = (maxLeverage: number): number => 1 / (2 * maxLeverage);

/**
 * The mark price at which the position is liquidated: where what is left of its margin, plus or minus the move, falls to the maintenance margin. Null when no price can
 * get there (a long at low leverage would need the price to go below zero).
 */
export function liquidationPx(p: Pick<PerpPosition, "side" | "size" | "entryPx" | "margin" | "maintenanceRate">): number | null {
  const s = sign(p.side);
  // margin + s * size * (P - entry) = size * P * rate  =>  P = (s * size * entry - margin) / (size * (s - rate))
  const px = (s * p.size * p.entryPx - p.margin) / (p.size * (s - p.maintenanceRate));
  return px > 0 && Number.isFinite(px) ? px : null;
}

/** The gain or loss on the price move alone, at a price. */
export const unrealized = (p: Pick<PerpPosition, "side" | "size" | "entryPx">, px: number): number => sign(p.side) * p.size * (px - p.entryPx);

/**
 * The price at which a position's result is `pct` percent of the margin put in, before fees: at 4x, -30% is a 7.5% move against it. This is how "stop at -30%" and "trim
 * at +200%" in a plan become prices; the percentage is of the money put in, not of the price.
 */
export function pxForReturn(entryPx: number, side: Side, leverage: number, pct: number): number {
  return entryPx * (1 + (sign(side) * pct) / 100 / leverage);
}

/** Whether `px` is on the losing side of the entry for this side, and short of liquidation: where a stop may go. */
function validStop(side: Side, entryPx: number, liqPx: number | null, px: number): boolean {
  if (side === "long") return px < entryPx && (liqPx === null || px > liqPx);
  return px > entryPx && (liqPx === null || px < liqPx);
}

function checkTrims(side: Side, entryPx: number, trims: unknown): Result<Trim[]> {
  if (trims === undefined || trims === null) return { ok: true, value: [] };
  if (!Array.isArray(trims) || trims.length > MAX_TRIMS) return fail(`Set up to ${MAX_TRIMS} take-profit levels.`);
  const out: Trim[] = [];
  let total = 0;
  for (const t of trims) {
    const px = (t as { px?: unknown })?.px;
    const fraction = (t as { fraction?: unknown })?.fraction;
    if (!finite(px) || px <= 0 || !finite(fraction) || fraction <= 0 || fraction > 1) return fail("Each take-profit needs a price and a share to sell, more than 0% and at most 100%.");
    if (side === "long" ? px <= entryPx : px >= entryPx) return fail(side === "long" ? "A take-profit for a long has to be above the entry price." : "A take-profit for a short has to be below the entry price.");
    total += fraction;
    out.push({ px, fraction });
  }
  if (total > 1 + 1e-9) return fail("The take-profits add up to more than the whole position.");
  // Nearest first: the order they would be reached in.
  out.sort((a, b) => (side === "long" ? a.px - b.px : b.px - a.px));
  return { ok: true, value: out };
}

export interface OpenOrder {
  market: string;
  side: Side;
  /** Paper USDC put in as margin. */
  margin: number;
  leverage: number;
  stopPx?: number | null;
  trims?: Trim[] | null;
}

/**
 * Opens a position at the market's real price for a market order. With one already open on that market, an order on the same side and at the same leverage
 * adds to it: the entry becomes the average and its stop and take-profits stay. The other side is refused: that position is closed first.
 */
export function openPosition(acc: PaperPerpsAccount, order: OpenOrder, market: PerpMarket | undefined, now: number): Result<{ account: PaperPerpsAccount; position: PerpPosition }> {
  if (!market || market.name !== order.market) return fail("That market isn't available.");
  if (order.side !== "long" && order.side !== "short") return fail("Choose long or short.");
  if (!Number.isInteger(order.leverage) || order.leverage < 1 || order.leverage > market.maxLeverage) return fail(`Leverage on ${market.symbol} is 1x to ${market.maxLeverage}x.`);
  if (!finite(order.margin) || order.margin <= 0) return fail("Enter an amount.");
  const held = acc.positions.find((p) => p.market === market.name);
  if (held && held.side !== order.side) return fail(`You hold a ${market.symbol} ${held.side}. Close it before going ${order.side}.`);
  if (held && held.leverage !== order.leverage) return fail(`Your ${market.symbol} ${held.side} is at ${held.leverage}x. Add to it at ${held.leverage}x.`);
  if (!held && acc.positions.length >= MAX_POSITIONS) return fail(`You can hold up to ${MAX_POSITIONS} positions at once.`);

  const px = fillPrice(market, order.side === "long" ? "buy" : "sell");
  const size = roundDown((order.margin * order.leverage) / px, market.szDecimals);
  const notional = size * px;
  if (size <= 0 || notional < MIN_NOTIONAL) return fail(`Minimum position size is $${MIN_NOTIONAL}.`);
  // The margin actually used is what the rounded size needs, so nothing is left behind the position by rounding.
  const margin = notional / order.leverage;
  const fee = notional * (market.takerFee ?? TAKER_FEE);
  if (margin + fee > acc.balance + 1e-9) return fail("Not enough balance, including the fee.");

  if (held) return addTo(acc, held, { size, px, margin, fee });

  const maintenanceRate = maintenanceRateFor(market.maxLeverage);
  const base = { side: order.side, size, entryPx: px, margin, maintenanceRate };
  const liq = liquidationPx(base);
  let stopPx: number | null = null;
  if (order.stopPx !== undefined && order.stopPx !== null) {
    if (!finite(order.stopPx) || !validStop(order.side, px, liq, order.stopPx)) {
      return fail(order.side === "long" ? "A stop for a long has to be below the entry price and above the liquidation price." : "A stop for a short has to be above the entry price and below the liquidation price.");
    }
    stopPx = order.stopPx;
  }
  const trims = checkTrims(order.side, px, order.trims);
  if (!trims.ok) return trims;

  const seq = acc.seq + 1;
  const position: PerpPosition = {
    id: `p${seq}`,
    market: market.name,
    symbol: market.symbol,
    side: order.side,
    size,
    sizeAtOpen: size,
    entryPx: px,
    leverage: order.leverage,
    marginIn: margin,
    margin,
    openFee: fee,
    funding: 0,
    maintenanceRate,
    stopPx,
    trims: trims.value,
    openedAt: now,
    fundingAt: now,
  };
  return { ok: true, value: { account: { ...acc, seq, balance: acc.balance - margin - fee, positions: [...acc.positions, position] }, position } };
}

/** Adds a fill to an open position on the same side: the entry is the average of the two, by size. */
function addTo(acc: PaperPerpsAccount, p: PerpPosition, fill: { size: number; px: number; margin: number; fee: number }): Result<{ account: PaperPerpsAccount; position: PerpPosition }> {
  const size = p.size + fill.size;
  const entryPx = (p.size * p.entryPx + fill.size * fill.px) / size;
  const merged: PerpPosition = { ...p, size, sizeAtOpen: p.sizeAtOpen + fill.size, entryPx, marginIn: p.marginIn + fill.margin, margin: p.margin + fill.margin, openFee: p.openFee + fill.fee };
  // The stop and take-profits are kept only if they still make sense from the new entry.
  if (merged.stopPx !== null && !validStop(merged.side, entryPx, liquidationPx(merged), merged.stopPx)) return fail("Your stop loss would be on the wrong side of the new entry. Change or remove it first.");
  if (!checkTrims(merged.side, entryPx, merged.trims).ok) return fail("Your take profit would be on the wrong side of the new entry. Change or remove it first.");
  return { ok: true, value: { account: { ...acc, balance: acc.balance - fill.margin - fill.fee, positions: acc.positions.map((x) => (x.id === p.id ? merged : x)) }, position: merged } };
}

/** Changes a position's stop and take-profits. Null (or an empty list) removes them. */
export function setExits(acc: PaperPerpsAccount, id: string, exits: { stopPx?: number | null; trims?: Trim[] | null }): Result<PaperPerpsAccount> {
  const p = acc.positions.find((x) => x.id === id);
  if (!p) return fail("That position isn't open any more.");
  let stopPx = p.stopPx;
  if (exits.stopPx !== undefined) {
    if (exits.stopPx === null) stopPx = null;
    else if (!finite(exits.stopPx) || !validStop(p.side, p.entryPx, liquidationPx(p), exits.stopPx)) {
      return fail(p.side === "long" ? "A stop for a long has to be below the entry price and above the liquidation price." : "A stop for a short has to be above the entry price and below the liquidation price.");
    } else stopPx = exits.stopPx;
  }
  let trims = p.trims;
  if (exits.trims !== undefined) {
    // Shares are of the size the position opened with, so what is left limits what can still be planned.
    const checked = checkTrims(p.side, p.entryPx, exits.trims);
    if (!checked.ok) return checked;
    const planned = checked.value.reduce((s, t) => s + t.fraction, 0) * p.sizeAtOpen;
    if (planned > p.size * (1 + 1e-9)) return fail("The take-profits add up to more than what is still open.");
    trims = checked.value;
  }
  return { ok: true, value: { ...acc, positions: acc.positions.map((x) => (x.id === id ? { ...x, stopPx, trims } : x)) } };
}

/** Closes `size` of a position at `px` (all of it when size is its whole size), paying the closing fee. */
function closeSome(acc: PaperPerpsAccount, p: PerpPosition, size: number, px: number, now: number, reason: CloseReason, feeRate = TAKER_FEE): PaperPerpsAccount {
  const all = size >= p.size - 1e-12;
  const q = all ? p.size : size;
  const share = q / p.size;
  const marginIn = p.marginIn * share;
  const margin = p.margin * share;
  const openFee = p.openFee * share;
  const funding = p.funding * share;
  let back: number;
  let closeFee: number;
  if (reason === "liquidated") {
    // The margin is gone: Hyperliquid's liquidation keeps what is left of it.
    back = 0;
    closeFee = 0;
  } else {
    closeFee = q * px * feeRate;
    back = Math.max(0, margin + unrealized({ side: p.side, size: q, entryPx: p.entryPx }, px) - closeFee);
  }
  const closed: ClosedPerp = {
    id: `${p.id}-${acc.seq + 1}`,
    market: p.market,
    symbol: p.symbol,
    side: p.side,
    size: q,
    entryPx: p.entryPx,
    exitPx: px,
    leverage: p.leverage,
    marginIn,
    pnl: back - marginIn - openFee,
    fees: openFee + closeFee,
    funding,
    openedAt: p.openedAt,
    closedAt: now,
    reason,
  };
  const rest = all
    ? null
    : { ...p, size: p.size - q, marginIn: p.marginIn - marginIn, margin: p.margin - margin, openFee: p.openFee - openFee, funding: p.funding - funding };
  return {
    ...acc,
    seq: acc.seq + 1,
    balance: acc.balance + back,
    positions: rest ? acc.positions.map((x) => (x.id === p.id ? rest : x)) : acc.positions.filter((x) => x.id !== p.id),
    history: [closed, ...acc.history].slice(0, MAX_HISTORY),
  };
}

/** Closes a share of a position (1 is all of it) at the market's real price for a market order. */
export function closePosition(acc: PaperPerpsAccount, id: string, fraction: number, market: PerpMarket | undefined, now: number): Result<PaperPerpsAccount> {
  const p = acc.positions.find((x) => x.id === id);
  if (!p) return fail("That position isn't open any more.");
  if (!market || market.name !== p.market) return fail(`${p.symbol} can't be priced right now. Try again in a moment.`);
  if (!finite(fraction) || fraction <= 0 || fraction > 1) return fail("Choose how much to close, more than 0% and at most 100%.");
  const px = fillPrice(market, p.side === "long" ? "sell" : "buy");
  const size = fraction >= 1 ? p.size : roundDown(p.size * fraction, market.szDecimals);
  if (size <= 0) return fail("That is less than the smallest size this market trades.");
  const remaining = p.size - size;
  // A part close must leave something that can still be traded; otherwise close it all.
  if (remaining > 0 && remaining * px < MIN_NOTIONAL) return { ok: true, value: closeSome(acc, p, p.size, px, now, "close", market.takerFee) };
  return { ok: true, value: closeSome(acc, p, size, px, now, "close", market.takerFee) };
}

/** What happened to a position while settling. */
export interface PerpEvent {
  kind: "liquidated" | "stop" | "trim";
  positionId: string;
  market: string;
  symbol: string;
  side: Side;
  px: number;
  /** The result of what was closed. */
  pnl: number;
}

/**
 * Brings the account up to `now`: funding since it was last counted, at the market's current hourly rate (longs pay when it is positive), then liquidation, the stop and
 * the take-profits, each against the mark price. A market that cannot be priced is left as it is until it can.
 *
 * Funding is counted from the current rate over the hours since the last settle, not hour by hour; settling every minute keeps that close to what was really paid.
 */
export function settle(acc: PaperPerpsAccount, markets: Map<string, PerpMarket>, now: number): { account: PaperPerpsAccount; events: PerpEvent[] } {
  let account = acc;
  const events: PerpEvent[] = [];
  for (const start of acc.positions) {
    const m = markets.get(start.market);
    if (!m) continue;
    let p: PerpPosition = start;
    const hours = Math.max(0, now - p.fundingAt) / 3600;
    if (hours > 0) {
      const paid = sign(p.side) * p.size * m.oraclePx * m.fundingHourly * hours;
      p = { ...p, margin: p.margin - paid, funding: p.funding + paid, fundingAt: now };
      account = { ...account, positions: account.positions.map((x) => (x.id === p.id ? p : x)) };
    }
    const mark = m.markPx;
    // A close always puts its trade first in the history.
    const event = (kind: PerpEvent["kind"], px: number) => events.push({ kind, positionId: p.id, market: p.market, symbol: p.symbol, side: p.side, px, pnl: account.history[0].pnl });

    // Liquidated when what is behind it falls to the maintenance margin.
    if (p.margin + unrealized(p, mark) <= p.size * mark * p.maintenanceRate) {
      account = closeSome(account, p, p.size, mark, now, "liquidated", m.takerFee);
      event("liquidated", mark);
      continue;
    }
    if (p.stopPx !== null && (p.side === "long" ? mark <= p.stopPx : mark >= p.stopPx)) {
      account = closeSome(account, p, p.size, fillPrice(m, p.side === "long" ? "sell" : "buy"), now, "stop", m.takerFee);
      event("stop", mark);
      continue;
    }
    // Take-profits reached, nearest first; the last one that leaves too little to trade takes the rest.
    let trims = p.trims;
    while (trims.length && (p.side === "long" ? mark >= trims[0].px : mark <= trims[0].px)) {
      const t = trims[0];
      trims = trims.slice(1);
      const px = fillPrice(m, p.side === "long" ? "sell" : "buy");
      let size = Math.min(p.size, roundDown(p.sizeAtOpen * t.fraction, m.szDecimals));
      if (size <= 0) continue;
      if ((p.size - size) * px < MIN_NOTIONAL) size = p.size;
      account = closeSome(account, p, size, px, now, "trim", m.takerFee);
      event("trim", mark);
      const left = account.positions.find((x) => x.id === p.id);
      if (!left) break;
      p = { ...left, trims };
      account = { ...account, positions: account.positions.map((x) => (x.id === p.id ? p : x)) };
    }
  }
  return { account, events };
}

export interface PositionView extends PerpPosition {
  markPx: number | null;
  /** The fee rate a close pays on this market. */
  closeFeeRate?: number;
  liquidationPx: number | null;
  /** Gain or loss on the price move, before fees still to pay. Null when the market can't be priced. */
  unrealizedPnl: number | null;
  /** That as a share of the margin put in, in percent. */
  roePct: number | null;
}

export interface AccountView {
  balance: number;
  /** Balance plus every position's margin and unrealized result. */
  equity: number;
  /** Equity against what the account started with. */
  totalPnl: number;
  positions: PositionView[];
  history: ClosedPerp[];
  startedAt: number;
  address?: string;
  tradeCount?: bigint;
}

/** What closing a position now would come to: the price move and funding, less the fee paid to open and the fee to close. Null when the market can't be priced. */
export function netPnl(p: Pick<PositionView, "margin" | "marginIn" | "openFee" | "size" | "markPx" | "unrealizedPnl" | "closeFeeRate">): number | null {
  if (p.unrealizedPnl === null || p.markPx === null) return null;
  return p.margin + p.unrealizedPnl - p.size * p.markPx * (p.closeFeeRate ?? TAKER_FEE) - p.marginIn - p.openFee;
}

/** The account as the screen shows it, at the markets' current prices. */
export function viewAccount(acc: PaperPerpsAccount, markets: Map<string, PerpMarket>): AccountView {
  const positions = acc.positions.map((p): PositionView => {
    const m = markets.get(p.market);
    const u = m ? unrealized(p, m.markPx) : null;
    return { ...p, markPx: m?.markPx ?? null, closeFeeRate: m?.takerFee ?? TAKER_FEE, liquidationPx: liquidationPx(p), unrealizedPnl: u, roePct: u === null ? null : (u / p.marginIn) * 100 };
  });
  const equity = acc.balance + positions.reduce((s, p) => s + p.margin + (p.unrealizedPnl ?? 0), 0);
  return { balance: acc.balance, equity, totalPnl: equity - PAPER_PERPS_START, positions, history: acc.history, startedAt: acc.startedAt, address: acc.address, tradeCount: acc.tradeCount };
}

/** Reads a stored account back, or null when it is not one (it is then started again). */
export function parseAccount(json: unknown): PaperPerpsAccount | null {
  const a = json as Partial<PaperPerpsAccount> | null;
  if (!a || !finite(a.balance) || !Array.isArray(a.positions) || !Array.isArray(a.history) || !finite(a.startedAt) || !finite(a.seq)) return null;
  return a as PaperPerpsAccount;
}

/** How many of the finished trades ended in a gain (a liquidation counts as a loss), and the share, or null when none finished. */
export function winRateOf(history: { pnl: number }[]): { wins: number; total: number; rate: number | null } {
  const wins = history.filter((t) => t.pnl > 0).length;
  return { wins, total: history.length, rate: history.length > 0 ? wins / history.length : null };
}
