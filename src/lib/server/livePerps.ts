import type { Hex } from "viem";
import { open as unseal, secretFromEnv } from "../agent/secret.ts";
import { fillPrice, HYPERLIQUID_INFO_URL, PERP_DEXES, type PerpMarket } from "../perps/markets.ts";
import {
  agentSendAsset,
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

export interface LiveState {
  summary: LiveSummary;
  orders: LiveOrder[];
  fills: ReturnType<typeof parseFills>;
  /** How the account holds its money (`userAbstraction`): "unifiedAccount" and "portfolioMargin" share one balance with the stock markets; anything else keeps them apart. */
  mode?: string | null;
  /** What is free to trade with on each other exchange ("xyz": the stock markets), where the account keeps it apart. */
  free?: Record<string, number>;
}

/** Whether the stock markets keep their own balance for this account, so money has to be moved there before a trade. */
const keepsApart = (mode: string | null | undefined) => mode !== "unifiedAccount" && mode !== "portfolioMargin";

/**
 * The wallet's account, its waiting orders and its recent fills, read at once. The positions and orders on the stock markets are read from their own exchange and joined in, so
 * the account reads as one.
 */
export async function readLive(wallet: string, fetcher: Fetch = fetch): Promise<LiveState> {
  const user = wallet.toLowerCase();
  const others = PERP_DEXES.filter((d) => d !== "");
  const [state, orders, fills, mode, ...rest] = await Promise.all([
    hlInfo({ type: "clearinghouseState", user }, fetcher),
    hlInfo({ type: "frontendOpenOrders", user }, fetcher),
    hlInfo({ type: "userFills", user }, fetcher),
    hlInfo<unknown>({ type: "userAbstraction", user }, fetcher).catch(() => null),
    ...others.map(async (dex) => ({ dex, state: parseClearinghouse(await hlInfo({ type: "clearinghouseState", user, dex }, fetcher)), orders: parseOpenOrders(await hlInfo({ type: "frontendOpenOrders", user, dex }, fetcher)) })),
  ]);
  const summary = parseClearinghouse(state);
  const allOrders = parseOpenOrders(orders);
  const free: Record<string, number> = {};
  for (const r of rest) {
    summary.positions.push(...r.state.positions);
    summary.accountValue += r.state.accountValue;
    summary.marginUsed += r.state.marginUsed;
    allOrders.push(...r.orders);
    free[r.dex] = r.state.withdrawable;
  }
  return { summary, orders: allOrders, fills: parseFills(fills), mode: typeof mode === "string" ? mode : null, free };
}

/** Moves what is free on an exchange's own balance back to the main perps account, so it counts as available and can be withdrawn. Best effort: a failure leaves it where it is. */
async function sweepBack(wallet: string, dex: string, send: (action: object) => Promise<ExchangeResult>): Promise<void> {
  try {
    const free = Math.floor(parseClearinghouse(await hlInfo({ type: "clearinghouseState", user: wallet.toLowerCase(), dex })).withdrawable * 100) / 100;
    if (free >= 0.01) await send(agentSendAsset(wallet, dex, "", free.toFixed(2)));
  } catch {
    /* it stays on the exchange, and the next trade there uses it */
  }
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
    // A transfer carries its nonce inside the action as well, and the two have to match.
    const sent = (action as { type?: string }).type === "agentSendAsset" ? { ...action, nonce } : action;
    const signature = await signL1(privateKey, sent, nonce);
    const res = await fetcher(HYPERLIQUID_EXCHANGE_URL, { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ action: sent, nonce, signature, vaultAddress: null, expiresAfter: null }), signal: AbortSignal.timeout(10_000) });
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
export async function runLiveAction(a: PerpAction, state: { summary: LiveSummary; orders: LiveOrder[]; mode?: string | null; free?: Record<string, number> }, markets: Map<string, PerpMarket>, send: (action: object) => Promise<ExchangeResult>, wallet: string): Promise<LiveResult> {
  if (a.action === "reset") return fail("A live account can't be reset.");
  const result = await perform(a, state, markets, send, wallet);
  // Whatever was moved to a stock market for the trade and not used goes back to the main account.
  const dex = markets.get(a.action === "open" ? a.market : a.id)?.dex;
  if (dex && keepsApart(state.mode)) await sweepBack(wallet, dex, send);
  return result;
}

async function perform(a: PerpAction, state: { summary: LiveSummary; orders: LiveOrder[]; mode?: string | null; free?: Record<string, number> }, markets: Map<string, PerpMarket>, send: (action: object) => Promise<ExchangeResult>, wallet: string): Promise<LiveResult> {
  if (a.action === "reset") return fail("A live account can't be reset.");

  if (a.action === "open") {
    const m = markets.get(a.market);
    if (!tradesLive(m)) return fail(m ? `${m.symbol} can't be traded live right now.` : "That market isn't available.");
    const held = state.summary.positions.find((p) => p.coin === m.name);
    if (held && held.side !== a.side) return fail(`You hold a ${m.symbol} ${held.side}. Close it before going ${a.side}.`);
    const leverage = held ? held.leverage : Math.round(a.leverage);
    if (!Number.isFinite(leverage) || leverage < 1 || leverage > m.maxLeverage) return fail(`Leverage on ${m.symbol} is from 1x to ${m.maxLeverage}x.`);
    if (!(a.margin > 0)) return fail("Put in an amount above zero.");
    // A stock market keeps its own balance (unless the account shares one): what is free there counts, and the rest is moved over from the main account below.
    const apart = m.dex !== "" && keepsApart(state.mode);
    const onExchange = apart ? (state.free?.[m.dex] ?? 0) : 0;
    if (a.margin > state.summary.withdrawable + onExchange + 1e-6) return fail("Not enough available in your Hyperliquid account.");
    const isBuy = a.side === "long";
    const px = fillPrice(m, isBuy ? "buy" : "sell");
    const size = roundSize((a.margin * leverage) / px, m.szDecimals);
    if (size * px < MIN_NOTIONAL) return fail(`Minimum position size is $${MIN_NOTIONAL}.`);
    if (!held && (a.stopPx || a.trims?.length)) {
      const bad = exitsProblem(a.side, m.markPx, a.stopPx, a.trims);
      if (bad) return fail(bad);
    }

    if (apart) {
      // The margin and the fee (up to 0.1% of the position, to be safe) have to be on the stock exchange's balance: move what is missing, rounded up to the cent.
      const need = a.margin * (1 + leverage * 0.001);
      const missing = Math.min(Math.ceil((need - onExchange) * 100) / 100, Math.floor(state.summary.withdrawable * 100) / 100);
      if (missing >= 0.01) {
        const err = firstError(await send(agentSendAsset(wallet, "", m.dex, missing.toFixed(2))));
        if (err) return fail(`Your money couldn't be moved to the stock markets: ${err}`);
      }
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
