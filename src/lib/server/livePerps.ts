import type { Hex } from "viem";
import { open as unseal, secretFromEnv } from "../agent/secret.ts";
import { fillPrice, HYPERLIQUID_INFO_URL, type PerpMarket } from "../perps/markets.ts";
import {
  parsePerpPnl,
  type PerpPnl,
  cancelAction,
  HYPERLIQUID_EXCHANGE_URL,
  leverageAction,
  limitWire,
  orderAction,
  parseClearinghouse,
  parseExchange,
  parseFills,
  parseOpenOrders,
  roundPx,
  roundSize,
  signL1,
  slippagePx,
  triggerWire,
  TRIGGER_SLIPPAGE,
  type ExchangeResult,
  type LiveOrder,
  type LiveSummary,
  type OrderWire,
} from "../perps/hyperliquid.ts";
import { liveView, tradesLive, type LiveAccountView } from "../perps/live.ts";
import { MIN_NOTIONAL, type Trim } from "../perps/paper.ts";
import type { PerpAction } from "../perps/signed.ts";
import { getStores } from "./stores.ts";
import { tradingKeyId } from "../perps/agents.ts";

/**
 * Live perps on Hyperliquid for one wallet: reading its account, and carrying out the same actions the paper account takes (open, close, stop and take profits), signed by
 * the wallet's trading key. A CoTrader suggests; the person presses the button; then this places it.
 */

type Fetch = typeof fetch;

export async function hlInfo<T>(body: object, fetcher: Fetch = fetch): Promise<T> {
  const res = await fetcher(HYPERLIQUID_INFO_URL, { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify(body), signal: AbortSignal.timeout(8_000), cache: "no-store" });
  if (!res.ok) throw new Error(`Hyperliquid answered ${res.status}`);
  return (await res.json()) as T;
}

/** The wallet's account, its waiting orders and its recent fills, read at once. */
export async function readLive(wallet: string, fetcher: Fetch = fetch): Promise<{ summary: LiveSummary; orders: LiveOrder[]; fills: ReturnType<typeof parseFills> }> {
  const user = wallet.toLowerCase();
  const [state, orders, fills] = await Promise.all([hlInfo({ type: "clearinghouseState", user }, fetcher), hlInfo({ type: "frontendOpenOrders", user }, fetcher), hlInfo({ type: "userFills", user }, fetcher)]);
  return { summary: parseClearinghouse(state), orders: parseOpenOrders(orders), fills: parseFills(fills) };
}

/** The wallet's perps P&L over the last day, week and month. */
export async function readPerpPnl(wallet: string, fetcher: Fetch = fetch): Promise<PerpPnl> {
  return parsePerpPnl(await hlInfo({ type: "portfolio", user: wallet.toLowerCase() }, fetcher));
}

export async function liveAccount(wallet: string, markets: Map<string, PerpMarket>): Promise<LiveAccountView> {
  const { summary, orders, fills } = await readLive(wallet);
  return liveView(summary, orders, fills, markets);
}

/** Whether Hyperliquid still has this trading key approved for the wallet (a person can remove it on Hyperliquid's own site). */
export async function keyStillApproved(wallet: string, keyAddress: string): Promise<boolean> {
  const agents = await hlInfo<unknown>({ type: "extraAgents", user: wallet.toLowerCase() });
  return Array.isArray(agents) && agents.some((a) => typeof (a as { address?: unknown })?.address === "string" && (a as { address: string }).address.toLowerCase() === keyAddress.toLowerCase());
}

let lastNonce = 0;
/** A nonce for the next action: the time in milliseconds, never the same twice from this process. */
export function nextNonce(now = Date.now()): number {
  lastNonce = Math.max(now, lastNonce + 1);
  return lastNonce;
}

/** Sends an action to Hyperliquid, signed by the trading key. */
export function exchangeWith(privateKey: Hex, fetcher: Fetch = fetch) {
  return async (action: object): Promise<ExchangeResult> => {
    const nonce = nextNonce();
    const signature = await signL1(privateKey, action, nonce);
    const res = await fetcher(HYPERLIQUID_EXCHANGE_URL, { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ action, nonce, signature, vaultAddress: null, expiresAfter: null }), signal: AbortSignal.timeout(10_000) });
    return parseExchange(await res.json().catch(() => null));
  };
}

/** The wallet's trading key, opened, when one is approved here and the server can open it. */
export async function tradingKeyFor(accountId: string, wallet: string): Promise<{ privateKey: Hex; address: string } | null> {
  const secret = secretFromEnv();
  if (!secret) return null;
  const row = await getStores().tradingKeys.get(tradingKeyId(accountId, wallet));
  if (!row?.approved) return null;
  const key = unseal(row.sealed, secret);
  return key ? { privateKey: key as Hex, address: row.address } : null;
}

export type LiveResult = { ok: true; note?: string } | { ok: false; error: string };
const fail = (error: string): LiveResult => ({ ok: false, error });

/** Hyperliquid's reason, made readable: its own words with any trailing "asset=4" left off. */
const reason = (e: string) => e.replace(/\s*asset=\d+\.?$/i, "").trim() || "Hyperliquid refused it.";

/** The first error in an answer, or null when every order went through. */
function firstError(r: ExchangeResult): string | null {
  if (!r.ok) return reason(r.error);
  const bad = r.statuses.find((s): s is { error: string } => "error" in s);
  return bad ? reason(bad.error) : null;
}

/** The stop and take profits for a position as trigger orders, each closing its share at market once its price is reached. */
function exitOrders(m: PerpMarket & { asset: number }, side: "long" | "short", size: number, stopPx: number | null | undefined, trims: Trim[] | null | undefined): OrderWire[] {
  const closeIsBuy = side === "short";
  const out: OrderWire[] = [];
  if (stopPx) {
    const px = roundPx(stopPx, m.szDecimals);
    out.push(triggerWire(m.asset, closeIsBuy, px, slippagePx(px, closeIsBuy, m.szDecimals, TRIGGER_SLIPPAGE), roundSize(size, m.szDecimals), "sl"));
  }
  for (const t of trims ?? []) {
    const px = roundPx(t.px, m.szDecimals);
    const part = t.fraction >= 1 ? size : roundSize(size * t.fraction, m.szDecimals);
    if (part > 0) out.push(triggerWire(m.asset, closeIsBuy, px, slippagePx(px, closeIsBuy, m.szDecimals, TRIGGER_SLIPPAGE), roundSize(part, m.szDecimals), "tp"));
  }
  return out;
}

/** Checks a stop and take profits against the price now: a stop is on the losing side, a take profit on the winning side. */
function exitsProblem(side: "long" | "short", markPx: number, stopPx: number | null | undefined, trims: Trim[] | null | undefined): string | null {
  const up = side === "long" ? 1 : -1;
  if (stopPx && up * (stopPx - markPx) >= 0) return `A stop for a ${side} is a price ${side === "long" ? "below" : "above"} the current price.`;
  if ((trims ?? []).some((t) => up * (t.px - markPx) <= 0)) return `A take profit for a ${side} is a price ${side === "long" ? "above" : "below"} the current price.`;
  return null;
}

/**
 * Carries out one action on the wallet's live account. `send` sends an action to Hyperliquid signed by the trading key (`exchangeWith`); `state` is the account read just
 * before, so the action is checked against what is held now. Opening uses isolated margin at the chosen leverage, so the margin put in is all a position can lose, as on paper.
 */
export async function runLiveAction(a: PerpAction, state: { summary: LiveSummary; orders: LiveOrder[] }, markets: Map<string, PerpMarket>, send: (action: object) => Promise<ExchangeResult>): Promise<LiveResult> {
  if (a.action === "reset") return fail("A live account can't be reset.");

  if (a.action === "open") {
    const m = markets.get(a.market);
    if (!tradesLive(m)) return fail(m ? `${m.symbol} trades on paper only for now.` : "That market isn't available.");
    const held = state.summary.positions.find((p) => p.coin === m.name);
    if (held && held.side !== a.side) return fail(`You hold a ${m.symbol} ${held.side}. Close it before going ${a.side}.`);
    const leverage = held ? held.leverage : Math.round(a.leverage);
    if (!Number.isFinite(leverage) || leverage < 1 || leverage > m.maxLeverage) return fail(`Leverage on ${m.symbol} is from 1x to ${m.maxLeverage}x.`);
    if (!(a.margin > 0)) return fail("Put in an amount above zero.");
    if (a.margin > state.summary.withdrawable + 1e-6) return fail("Not enough available in your Hyperliquid account.");
    const isBuy = a.side === "long";
    const px = fillPrice(m, isBuy ? "buy" : "sell");
    const size = roundSize((a.margin * leverage) / px, m.szDecimals);
    if (size * px < MIN_NOTIONAL) return fail(`Minimum position size is $${MIN_NOTIONAL}.`);
    if (!held && (a.stopPx || a.trims?.length)) {
      const bad = exitsProblem(a.side, m.markPx, a.stopPx, a.trims);
      if (bad) return fail(bad);
    }

    if (!held) {
      const lev = await send(leverageAction(m.asset, leverage, false));
      const err = firstError(lev);
      if (err) return fail(err);
    }
    const placed = await send(orderAction([limitWire(m.asset, isBuy, slippagePx(px, isBuy, m.szDecimals), size, false, "Ioc")]));
    const err = firstError(placed);
    if (err) return fail(err);
    const fill = placed.ok ? placed.statuses.find((s): s is { filled: { totalSz: number; avgPx: number; oid: number } } => "filled" in s) : undefined;
    if (!fill) return fail("The order didn't fill: the price moved too far. Nothing was opened.");

    // A new position gets its stop and take profits once it is open, sized to what filled.
    if (!held && (a.stopPx || a.trims?.length)) {
      const exits = await send(orderAction(exitOrders(m, a.side, fill.filled.totalSz, a.stopPx, a.trims)));
      const bad = firstError(exits);
      if (bad) return { ok: true, note: `The position is open, but its stop loss or take profit wasn't set: ${bad} Set them with SL & TP.` };
    }
    return { ok: true };
  }

  const held = state.summary.positions.find((p) => p.coin === a.id);
  const m = markets.get(a.id);
  if (!held) return fail("That position is already closed.");
  if (!tradesLive(m)) return fail("That market can't be traded right now.");
  const isLong = held.side === "long";
  const waiting = state.orders.filter((o) => o.coin === held.coin && o.reduceOnly && o.triggerPx !== null);

  if (a.action === "close") {
    const fraction = Math.min(1, Math.max(0, a.fraction));
    const size = fraction >= 1 ? held.size : roundSize(held.size * fraction, m.szDecimals);
    if (!(size > 0)) return fail("That is less than the smallest size this market trades.");
    const closeIsBuy = !isLong;
    const placed = await send(orderAction([limitWire(m.asset, closeIsBuy, slippagePx(fillPrice(m, closeIsBuy ? "buy" : "sell"), closeIsBuy, m.szDecimals), size, true, "Ioc")]));
    const err = firstError(placed);
    if (err) return fail(err);
    if (!(placed.ok && placed.statuses.some((s) => "filled" in s))) return fail("The order didn't fill: the price moved too far. Nothing was closed.");
    // Closed in full: its stop and take profits have nothing left to close, so they are taken off the book.
    if (fraction >= 1 && waiting.length > 0) await send(cancelAction(waiting.map((o) => ({ a: m.asset, o: o.oid }))));
    return { ok: true };
  }

  // Stop and take profits: the ones waiting are replaced by the new ones. One left out (undefined) stays as it is; null or an empty list removes it.
  const bad = exitsProblem(held.side, m.markPx, a.stopPx, a.trims);
  if (bad) return fail(bad);
  const replaced = waiting.filter((o) => (o.tpsl === "sl" ? a.stopPx !== undefined : a.trims !== undefined));
  if (replaced.length > 0) {
    const err = firstError(await send(cancelAction(replaced.map((o) => ({ a: m.asset, o: o.oid })))));
    if (err) return fail(err);
  }
  const orders = exitOrders(m, held.side, held.size, a.stopPx, a.trims);
  if (orders.length === 0) return { ok: true };
  const err = firstError(await send(orderAction(orders)));
  return err ? fail(`Your old stop and take profits were removed, but the new ones weren't set: ${err}`) : { ok: true };
}
