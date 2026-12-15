import type { PerpMarket } from "../perps/markets.ts";
import { closePosition, newAccount, openPosition, settle, viewAccount, type PerpEvent, type Side } from "../perps/paper.ts";
import { accrueCarry, carryResult, carryValue, closeCarry, openCarry } from "./carry.ts";
import { vetCarry, vetOpen } from "./guard.ts";
import { planFor, type StartInput } from "./plan.ts";
import { decide, type Action, type JournalView } from "./strategies.ts";
import { MAX_EVENTS, type AutopilotConfig, type AutopilotEvent, type AutopilotState, type EventCode, type Status } from "./types.ts";

/** How often it looks at the markets to decide (seconds). Settling (stops, funding, liquidation) happens on every run. */
export const DECIDE_EVERY = 15 * 60;
/** A run that found nothing to do is noted at most this often (seconds), so the feed is not filled with it. */
const WAIT_NOTE_EVERY = 6 * 3600;

export const DEFAULT_MAX_POSITION_PCT = 30;
export const DEFAULT_MAX_DRAWDOWN_PCT = 10;

/** A new run: the budget in cash, nothing open, and the limits the goal allows. */
export function startState(input: StartInput, now: number): AutopilotState {
  const plan = planFor(input.targetPct, input.days);
  const { wallet, venue, ...goal } = input;
  const config: AutopilotConfig = { ...goal, maxLeverage: plan.maxLeverage, maxPositionPct: input.rules?.positionPct ?? DEFAULT_MAX_POSITION_PCT, maxDrawdownPct: input.rules?.drawdownPct ?? DEFAULT_MAX_DRAWDOWN_PCT, startedAt: now, deadline: now + input.days * 86_400 };
  return { ...(wallet || venue ? { live: { wallet: wallet ?? venue!, venue: venue ?? ("hyperliquid" as const), holdings: [], realized: 0, unrealized: 0 } } : {}), config, status: "running", account: { ...newAccount(now), balance: input.budget }, carry: [], vault: 0, peakEquity: input.budget, events: [], lastDecisionAt: 0, lastRunAt: now, seq: 0 };
}

/** What the run is worth now: cash, open positions at the mark, and hedged positions with their funding. The vault is not in it. */
export function equityOf(state: AutopilotState, markets: Map<string, PerpMarket>): number {
  return viewAccount(state.account, markets).equity + state.carry.reduce((s, l) => s + carryValue(l), 0);
}

/** How far toward the target it is, in percent of the target: the vault counts. Can be negative. */
export function progressPct(state: AutopilotState, equity: number): number {
  const gain = ((equity + state.vault - state.config.budget) / state.config.budget) * 100;
  return (gain / state.config.targetPct) * 100;
}

const isLive = (s: Status) => s === "running" || s === "paused";

const note = (state: AutopilotState, now: number, code: EventCode, data: AutopilotEvent["data"] = {}): AutopilotState => ({ ...state, events: [{ at: now, code, data }, ...state.events].slice(0, MAX_EVENTS) });

const money = (n: number) => Math.round(n * 100) / 100;

/** What a decision that opened or closed a directional position tells the journal, so the CoTrader can learn from Autopilot's own trades. */
export interface JournalNote {
  kind: "open" | "close";
  market: string;
  symbol: string;
  side: Side;
  leverage: number;
  margin: number;
  positionId: string;
  /** Seconds. */
  at: number;
}

export interface StepResult {
  state: AutopilotState;
  notes: JournalNote[];
}

/** Closes everything: every position at its market's price, every hedged position with its funding. A market that cannot be priced is left, to be closed on a later run. */
export function closeAll(state: AutopilotState, markets: Map<string, PerpMarket>, now: number): AutopilotState {
  let s = state;
  for (const p of state.account.positions) {
    const r = closePosition(s.account, p.id, 1, markets.get(p.market), now);
    if (r.ok) s = { ...s, account: r.value };
  }
  for (const l of state.carry) {
    const r = closeCarry(s, l.id, markets.get(l.market));
    if (r) s = r.state;
  }
  return s;
}

/** Closes everything and sets the run's final status; profit above the budget goes to the vault when the target was reached. */
function finish(state: AutopilotState, markets: Map<string, PerpMarket>, now: number, status: Status, sweep: boolean): AutopilotState {
  let s = closeAll(state, markets, now);
  if (sweep && s.account.balance > s.config.budget) {
    const profit = s.account.balance - s.config.budget;
    s = { ...s, vault: s.vault + profit, account: { ...s.account, balance: s.config.budget } };
  }
  return { ...s, status };
}

/** The kill switch: closes everything now and stops for good. */
export function kill(state: AutopilotState, markets: Map<string, PerpMarket>, now: number): AutopilotState {
  if (!isLive(state.status)) return state;
  return note(finish(state, markets, now, "stopped", false), now, "killed");
}

export function pause(state: AutopilotState, now: number): AutopilotState {
  return state.status === "running" ? note({ ...state, status: "paused" }, now, "paused") : state;
}

export function resume(state: AutopilotState, now: number): AutopilotState {
  return state.status === "paused" ? note({ ...state, status: "running", lastDecisionAt: 0 }, now, "resumed") : state;
}

const EVENT_CODE: Record<PerpEvent["kind"], EventCode> = { stop: "stop", trim: "trim", liquidated: "liquidated" };

/** Applies what the strategy wanted, through the limits. An order the limits refuse is dropped, and a run that did nothing is noted as waiting. */
function apply(state: AutopilotState, actions: Action[], markets: Map<string, PerpMarket>, now: number): StepResult {
  let s = state;
  const notes: JournalNote[] = [];
  let did = false;
  for (const a of actions) {
    if (a.type === "open") {
      if (vetOpen(s, { leverage: a.leverage, margin: a.margin }, a.market) !== null) continue;
      const r = openPosition(s.account, { market: a.market.name, side: a.side, margin: a.margin, leverage: a.leverage, stopPx: a.stopPx, trims: [{ px: a.takePx, fraction: 1 }] }, a.market, now);
      if (!r.ok) continue;
      s = note({ ...s, account: r.value.account }, now, "opened", { market: a.market.symbol, side: a.side, leverage: a.leverage, margin: money(r.value.position.marginIn), apr: Math.round(a.apr * 100) });
      notes.push({ kind: "open", market: a.market.name, symbol: a.market.symbol, side: a.side, leverage: a.leverage, margin: r.value.position.marginIn, positionId: r.value.position.id, at: now });
      did = true;
    } else if (a.type === "close") {
      const p = s.account.positions.find((x) => x.id === a.positionId);
      const m = p ? markets.get(p.market) : undefined;
      if (!p || !m) continue;
      const r = closePosition(s.account, p.id, 1, m, now);
      if (!r.ok) continue;
      s = note({ ...s, account: r.value }, now, "closed", { market: p.symbol, side: p.side, pnl: money(r.value.history[0].pnl), why: a.why });
      notes.push({ kind: "close", market: p.market, symbol: p.symbol, side: p.side, leverage: p.leverage, margin: p.marginIn, positionId: p.id, at: now });
      did = true;
    } else if (a.type === "carry_open") {
      if (vetCarry(s, a.capital, a.market) !== null) continue;
      s = note(openCarry(s, a.market, a.capital, now), now, "carry_opened", { market: a.market.symbol, capital: money(a.capital), apr: Math.round(a.apr * 1000) / 10 });
      did = true;
    } else if (a.type === "carry_close") {
      const leg = s.carry.find((l) => l.id === a.legId);
      const r = leg ? closeCarry(s, leg.id, markets.get(leg.market)) : null;
      if (!r) continue;
      s = note(r.state, now, "carry_closed", { market: r.leg.symbol, result: money(r.result), why: a.why });
      did = true;
    }
  }
  if (!did) {
    const why = actions.find((a): a is Extract<Action, { type: "wait" }> => a.type === "wait")?.why ?? "limits";
    const last = s.events.find((e) => e.code === "waited");
    if (!last || now - last.at >= WAIT_NOTE_EVERY || last.data.why !== why) s = note(s, now, "waited", { why });
  }
  return { state: s, notes };
}

/**
 * One run, brought up to `now`: settle (funding, stops, take-profits, liquidation), then the checks that end a run (the deadline, the target, the drawdown limit), then, when due
 * and still running, ask the strategy what to do and apply it through the limits. Pure, so every rule is tested on its own and a run that fails changes nothing.
 */
export function step(state: AutopilotState, markets: Map<string, PerpMarket>, now: number, view: JournalView = { rules: [] }): StepResult {
  if (!isLive(state.status)) return { state, notes: [] };
  const settled = settle(state.account, markets, now);
  let s: AutopilotState = { ...state, account: settled.account, carry: accrueCarry(state.carry, markets, now), lastRunAt: now };
  for (const e of settled.events) s = note(s, now, EVENT_CODE[e.kind], { market: e.symbol, side: e.side, pnl: money(e.pnl) });

  const equity = equityOf(s, markets);
  s = { ...s, peakEquity: Math.max(s.peakEquity, equity) };
  const c = s.config;

  if (now >= c.deadline) return { state: note(finish(s, markets, now, "ended", ((equity - c.budget) / c.budget) * 100 > 0), now, "deadline"), notes: [] };
  if (progressPct(s, equity) >= 100) return { state: note(finish(s, markets, now, "target_hit", true), now, "target", { gain: money(equity + s.vault - c.budget) }), notes: [] };
  if (((s.peakEquity - equity) / s.peakEquity) * 100 >= c.maxDrawdownPct) return { state: note(finish(s, markets, now, "drawdown", false), now, "drawdown", { pct: Math.round(((s.peakEquity - equity) / s.peakEquity) * 1000) / 10 }), notes: [] };

  if (s.status !== "running" || now - s.lastDecisionAt < DECIDE_EVERY) return { state: s, notes: [] };
  s = { ...s, lastDecisionAt: now };
  return apply(s, decide(s, markets, now, view), markets, now);
}

/** A hedged position's result so far, for the screen. */
export const legResult = carryResult;
