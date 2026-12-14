import type { LiveFill, LiveOrder, LiveSummary } from "../perps/hyperliquid.ts";
import type { PerpMarket } from "../perps/markets.ts";
import type { PerpPosition } from "../perps/paper.ts";
import type { PerpAction } from "../perps/signed.ts";
import { vetOpen } from "./guard.ts";
import { DEFAULT_RULES } from "./share.ts";
import { DECIDE_EVERY } from "./engine.ts";
import { decide, type JournalView } from "./strategies.ts";
import { MAX_EVENTS, type AutopilotEvent, type AutopilotState, type EventCode, type LiveHolding, type Status } from "./types.ts";

/**
 * Autopilot with real money, on Hyperliquid, Jupiter or Strike. It only ever touches positions it opened itself, never opens in a market the person already holds, and
 * never keeps a position without a stop loss: resting on the exchange, or watched here on a venue that keeps none. The budget is what it may put to work: the person chooses it.
 */

export interface LiveRead {
  summary: LiveSummary;
  orders: LiveOrder[];
  fills: LiveFill[];
  mode?: string | null;
  free?: Record<string, number>;
}

export interface LiveIo {
  read(): Promise<LiveRead>;
  act(action: PerpAction, state: LiveRead): Promise<{ ok: true; note?: string } | { ok: false; error: string; unsure?: boolean }>;
  save(state: AutopilotState): Promise<void>;
  /** A venue that keeps no stop order or fill history: Autopilot watches the stop and take-profit itself, and counts a result from what the position last showed. */
  watched?: boolean;
  /** The only markets it can trade, when not all of them. */
  only?: string[];
}

/** How long an order that has not shown up as a position is still waited for, on a venue that fills a moment later (seconds). */
const FILL_WAIT = 600;

const money = (n: number) => Math.round(n * 100) / 100;
const note = (s: AutopilotState, at: number, code: EventCode, data: AutopilotEvent["data"] = {}): AutopilotState => ({ ...s, events: [{ at, code, data }, ...s.events].slice(0, MAX_EVENTS) });
const isLive = (s: Status) => s === "running" || s === "paused";

const heldFor = (r: LiveRead, h: LiveHolding) => r.summary.positions.find((p) => p.coin === h.market && p.side === h.side);
/** The part of the exchange's position that is Autopilot's (the person may have added to it). */
const share = (h: LiveHolding, size: number) => (h.size > 0 ? Math.min(1, h.size / size) : 1);

/** What the run is worth: the budget, what it has realized, and what its open positions are up or down. */
export function liveEquity(state: AutopilotState): number {
  const l = state.live!;
  return state.config.budget + l.realized + l.unrealized;
}

/** Brings the run's holdings in line with the exchange: a position that is gone has its result added up from the fills. */
function reconcile(state: AutopilotState, r: LiveRead, now: number, watched = false): AutopilotState {
  let s = state;
  const keep: LiveHolding[] = [];
  let realized = s.live!.realized;
  let unrealized = 0;
  for (const h of s.live!.holdings) {
    const p = h.closed ? undefined : heldFor(r, h);
    const fills = r.fills.filter((f) => f.coin === h.market && f.time >= (h.openedAt - 60) * 1000);
    if (p) {
      const size = h.size > 0 ? h.size : p.size;
      const pnl = p.unrealizedPnl * share({ ...h, size }, p.size);
      keep.push({ ...h, size, ...(watched ? { lastPnl: pnl } : {}) });
      unrealized += pnl;
    } else if (fills.length > 0) {
      const pnl = fills.reduce((t, f) => t + f.closedPnl - f.fee, 0);
      realized += pnl;
      s = note(s, now, "closed", { market: h.symbol, side: h.side, pnl: money(pnl), why: "exchange" });
    }
    else if (watched && h.size > 0) {
      const pnl = h.lastPnl ?? 0;
      realized += pnl;
      s = note(s, now, h.exit ?? "closed", { market: h.symbol, side: h.side, pnl: money(pnl), why: "exchange" });
    } else if (watched && now - h.openedAt < FILL_WAIT) keep.push(h);
    // Gone with no fills: the order never went through, so there is nothing to count.
  }
  return { ...s, live: { ...s.live!, holdings: keep, realized, unrealized } };
}

async function closeOne(io: LiveIo, r: LiveRead, h: LiveHolding): Promise<boolean> {
  const p = heldFor(r, h);
  if (!p) return true;
  if (h.closed) return true;
  const part = share(h, p.size);
  const res = await io.act({ action: "close", id: h.market, fraction: part }, r);
  if (res.ok && part < 1) h.closed = true;
  return res.ok;
}

/** Closes all of Autopilot's positions. `done` is false when one of them would not close, and the run then stays live so it is tried again. */
async function closeAllLive(state: AutopilotState, io: LiveIo, now: number): Promise<{ state: AutopilotState; done: boolean }> {
  let r = await io.read();
  let done = true;
  for (const h of state.live!.holdings) {
    if (!(await closeOne(io, r, h))) done = false;
    r = await io.read();
  }
  const next = reconcile(state, r, now, io.watched);
  // Where a close or an order fills a moment later, taking it is not the end of it: the run stays watched until nothing is left.
  return { state: next, done: done && (!io.watched || next.live!.holdings.length === 0) };
}

/** The kill switch. */
export async function killLive(state: AutopilotState, io: LiveIo, now: number): Promise<{ state: AutopilotState; done: boolean }> {
  const closed = await closeAllLive(state, io, now);
  // Not all closed: it is paused, so nothing new opens while the person tries again.
  const next = closed.done ? note({ ...closed.state, status: "stopped" }, now, "killed") : note({ ...closed.state, status: "paused" }, now, "failed", { reason: "A position is not closed yet. Press stop again in a moment, or close it on Perps." });
  await io.save(next);
  return { state: next, done: closed.done };
}

export async function stepLive(state: AutopilotState, markets: Map<string, PerpMarket>, now: number, io: LiveIo, view: JournalView = { rules: [] }): Promise<AutopilotState> {
  if (!state.live || !isLive(state.status)) return state;
  let r = await io.read();
  let s: AutopilotState = { ...reconcile(state, r, now, io.watched), lastRunAt: now };
  const c = s.config;

  // Where no stop can rest on the venue, the stop and the take-profit are checked here, on every run, as shares of the margin.
  if (io.watched) {
    const rules = { ...DEFAULT_RULES, ...c.rules };
    for (const h of s.live!.holdings) {
      const exit = h.lastPnl === undefined ? null : h.lastPnl <= -(rules.stopPct / 100) * h.margin ? "stop" : h.lastPnl >= (rules.takePct / 100) * h.margin ? "trim" : null;
      if (!exit) continue;
      h.exit = exit;
      if (!(await closeOne(io, r, h))) {
        // Said once a quarter hour, not on every run.
        const reason = `The ${h.symbol} position is past its ${exit === "stop" ? "stop" : "target"} and would not close. Close it on Perps.`;
        if (!s.events.some((e) => e.code === "failed" && e.data.reason === reason && now - e.at < DECIDE_EVERY)) s = note(s, now, "failed", { reason });
        continue;
      }
      r = await io.read();
      s = reconcile(s, r, now, true);
    }
  }
  // A position without a stop on the exchange is not kept.
  for (const h of io.watched ? [] : s.live!.holdings) {
    if (r.orders.some((o) => o.coin === h.market && o.tpsl === "sl")) continue;
    if (await closeOne(io, r, h)) s = note(s, now, "failed", { reason: `The ${h.symbol} position had no stop loss, so it was closed.` });
    r = await io.read();
    s = reconcile(s, r, now, io.watched);
  }

  const equity = liveEquity(s);
  s = { ...s, peakEquity: Math.max(s.peakEquity, equity) };
  const drop = ((s.peakEquity - equity) / s.peakEquity) * 100;
  const gain = ((equity - c.budget) / c.budget) * 100;
  const end: [Status, EventCode, AutopilotEvent["data"]] | null =
    now >= c.deadline ? ["ended", "deadline", {}] : gain >= c.targetPct ? ["target_hit", "target", { gain: money(equity - c.budget) }] : drop >= c.maxDrawdownPct ? ["drawdown", "drawdown", { pct: Math.round(drop * 10) / 10 }] : null;
  if (end) {
    const closed = await closeAllLive(s, io, now);
    s = closed.done ? note({ ...closed.state, status: end[0] }, now, end[1], end[2]) : note(closed.state, now, "failed", { reason: "A position would not close. It will be tried again." });
    await io.save(s);
    return s;
  }

  if (s.status !== "running" || now - s.lastDecisionAt < DECIDE_EVERY) {
    await io.save(s);
    return s;
  }
  s = { ...s, lastDecisionAt: now };
  await io.save(s);

  const used = s.live!.holdings.reduce((t, h) => t + h.margin, 0);
  const balance = Math.max(0, Math.min(c.budget + s.live!.realized - used, r.summary.withdrawable));
  const positions = s.live!.holdings.map((h) => ({ id: h.market, market: h.market, symbol: h.symbol, side: h.side, leverage: h.leverage, marginIn: h.margin, openedAt: h.openedAt }) as PerpPosition);
  const asState: AutopilotState = { ...s, account: { ...s.account, balance, positions } };
  // Markets the person already holds themselves are not offered to the strategy.
  const mine = new Set(s.live!.holdings.map((h) => h.market));
  const open = new Map([...markets].filter(([name]) => (!io.only || io.only.includes(name)) && (mine.has(name) || !r.summary.positions.some((p) => p.coin === name))));

  for (const a of decide(asState, open, now, view)) {
    if (a.type === "close") {
      const h = s.live!.holdings.find((x) => x.market === a.positionId);
      if (!h || !(await closeOne(io, r, h))) continue;
      r = await io.read();
      s = reconcile(s, r, now, io.watched);
    } else if (a.type === "open") {
      if (vetOpen(asState, { leverage: a.leverage, margin: a.margin }, a.market) !== null) continue;
      const holding: LiveHolding = { market: a.market.name, symbol: a.market.symbol, side: a.side, leverage: a.leverage, margin: a.margin, size: 0, openedAt: now };
      // Written down before it is sent: if the answer is lost, the next run finds the position and checks its stop.
      s = { ...s, live: { ...s.live!, holdings: [...s.live!.holdings, holding] } };
      await io.save(s);
      const res = await io.act({ action: "open", market: holding.market, side: a.side, margin: a.margin, leverage: a.leverage, stopPx: a.stopPx, trims: [{ px: a.takePx, fraction: 1 }] }, r);
      r = await io.read();
      if (!res.ok) {
        // An order that may have gone through stays written down, so its position is watched if it shows up.
        if (!res.unsure) s = { ...s, live: { ...s.live!, holdings: s.live!.holdings.filter((x) => x !== holding) } };
        s = note(s, now, "failed", { reason: res.error });
        continue;
      }
      s = note(reconcile(s, r, now, io.watched), now, "opened", { market: holding.symbol, side: a.side, leverage: a.leverage, margin: money(a.margin), apr: Math.round(a.apr * 100) });
      const placed = s.live!.holdings.find((x) => x.market === holding.market);
      if (res.note && placed && (await closeOne(io, r, placed))) {
        s = note(s, now, "failed", { reason: res.note });
        r = await io.read();
        s = reconcile(s, r, now, io.watched);
      }
    }
  }
  await io.save(s);
  return s;
}
