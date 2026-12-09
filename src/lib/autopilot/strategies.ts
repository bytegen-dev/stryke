import type { Lesson } from "../journal/lessons.ts";
import type { PerpMarket } from "../perps/markets.ts";
import { pxForReturn, type Side } from "../perps/paper.ts";
import { carryResult } from "./carry.ts";
import { MAX_CARRY_PCT } from "./guard.ts";
import type { AutopilotState } from "./types.ts";

const HOURS_A_YEAR = 24 * 365;

/** A market is only considered when it is large and liquid enough that a practice fill at its book price is believable. */
export const MIN_VOLUME_USD = 100_000_000;
export const MIN_OPEN_INTEREST_USD = 50_000_000;

/** Steady mode: open a hedged position when funding pays at least this (a year's worth, as a fraction), close it when it falls below the second, or goes negative. */
export const CARRY_OPEN_APR = 0.08;
export const CARRY_CLOSE_APR = 0.02;
/** Closing and reopening costs fees, so a hedged position is held at least this long (seconds) unless funding turns against it. */
export const CARRY_MIN_HOLD = 24 * 3600;

/** Active mode: a crowd has piled in when funding is this far from zero (a year's worth, as a fraction) and the price has moved its way over the last day. */
export const CROWD_APR = 0.4;
export const CROWD_MOVE = 0.03;
/** An active position is closed after this long, or when the crowd it faded has gone (seconds). */
export const FADE_MAX_HOLD = 3 * 24 * 3600;
export const FADE_MIN_HOLD = 6 * 3600;
/** The leverage and the stop and take-profit of an active position, in percent of its margin. */
export const FADE_LEVERAGE = 3;
export const FADE_STOP_ROE = 25;
export const FADE_TAKE_ROE = 40;

export type WaitReason = "no_signal" | "journal_rule" | "limits";

export type Action =
  | { type: "open"; market: PerpMarket; side: Side; leverage: number; margin: number; stopPx: number; takePx: number; apr: number }
  | { type: "close"; positionId: string; why: "held_long" | "crowd_gone" }
  | { type: "carry_open"; market: PerpMarket; capital: number; apr: number }
  | { type: "carry_close"; legId: string; why: "thin" | "negative" }
  | { type: "wait"; why: WaitReason };

/** What a strategy may ask of the journal: whether a pattern has been losing, so it should not be repeated. */
export interface JournalView {
  rules: Lesson[];
}

/** Whether the journal has a rule against going this way in this market (it lost most of the time). */
export function blockedByJournal(view: JournalView, market: PerpMarket, side: Side): boolean {
  const direction = side === "long" ? 1 : -1;
  return view.rules.some((l) => l.type === "rule" && l.scope.by === "market" && l.scope.direction === direction && l.scope.kind === "perp" && l.scope.market.toLowerCase() === market.symbol.toLowerCase());
}

const aprOf = (m: PerpMarket) => m.fundingHourly * HOURS_A_YEAR;
const liquid = (m: PerpMarket) => m.dex === "" && m.dayVolumeUsd >= MIN_VOLUME_USD && m.openInterestUsd >= MIN_OPEN_INTEREST_USD;

/** Steady mode: the hedged position and when to leave it. Pure. */
function steady(state: AutopilotState, markets: Map<string, PerpMarket>, now: number): Action[] {
  const actions: Action[] = [];
  for (const leg of state.carry) {
    const m = markets.get(leg.market);
    if (!m) continue;
    const apr = aprOf(m);
    if (apr < 0) actions.push({ type: "carry_close", legId: leg.id, why: "negative" });
    else if (apr < CARRY_CLOSE_APR && now - leg.openedAt >= CARRY_MIN_HOLD && carryResult(leg, m) > -leg.capital * 0.01) actions.push({ type: "carry_close", legId: leg.id, why: "thin" });
  }
  if (state.carry.length === 0) {
    const best = [...markets.values()].filter((m) => liquid(m) && aprOf(m) >= CARRY_OPEN_APR).sort((a, b) => aprOf(b) - aprOf(a))[0];
    if (best) {
      const capital = Math.floor(Math.min(state.config.budget * (MAX_CARRY_PCT / 100), state.account.balance / 2 / 1.01) * 100) / 100;
      actions.push({ type: "carry_open", market: best, capital, apr: aprOf(best) });
    }
  }
  return actions;
}

/** Active mode: fade a crowd. Funding far from zero says one side has piled in; with the price also running that way over the day, bet the other way, small and with a stop. */
function active(state: AutopilotState, markets: Map<string, PerpMarket>, now: number, view: JournalView): Action[] {
  const actions: Action[] = [];
  for (const p of state.account.positions) {
    const m = markets.get(p.market);
    if (!m) continue;
    const held = now - p.openedAt;
    const apr = aprOf(m);
    // Crowd gone: funding is back inside the band, or has crossed over.
    const crowdGone = p.side === "short" ? apr < CROWD_APR / 2 : apr > -CROWD_APR / 2;
    if (held >= FADE_MAX_HOLD) actions.push({ type: "close", positionId: p.id, why: "held_long" });
    else if (held >= FADE_MIN_HOLD && crowdGone) actions.push({ type: "close", positionId: p.id, why: "crowd_gone" });
  }
  const held = new Set(state.account.positions.map((p) => p.market));
  const leverage = Math.min(state.config.maxLeverage, FADE_LEVERAGE);
  const candidates = [...markets.values()]
    .filter((m) => liquid(m) && m.maxLeverage >= leverage && !held.has(m.name) && m.prevDayPx)
    .map((m) => {
      const apr = aprOf(m);
      const move = m.markPx / m.prevDayPx! - 1;
      // Crowded long (funding high, price up): fade with a short. Crowded short (funding very negative, price down): fade with a long.
      const side: Side | null = apr >= CROWD_APR && move >= CROWD_MOVE ? "short" : apr <= -CROWD_APR && move <= -CROWD_MOVE ? "long" : null;
      return side ? { m, side, apr } : null;
    })
    .filter((c): c is { m: PerpMarket; side: Side; apr: number } => c !== null)
    .sort((a, b) => Math.abs(b.apr) - Math.abs(a.apr));
  if (candidates.length === 0) return actions.length ? actions : [{ type: "wait", why: "no_signal" }];
  let blocked = false;
  for (const c of candidates) {
    if (blockedByJournal(view, c.m, c.side)) {
      blocked = true;
      continue;
    }
    const margin = Math.floor(Math.min(state.account.balance, (state.config.maxPositionPct / 100) * state.config.budget) * 100) / 100;
    const entry = c.m.markPx;
    actions.push({ type: "open", market: c.m, side: c.side, leverage, margin, stopPx: pxForReturn(entry, c.side, leverage, -FADE_STOP_ROE), takePx: pxForReturn(entry, c.side, leverage, FADE_TAKE_ROE), apr: c.apr });
    return actions;
  }
  return actions.length ? actions : [{ type: "wait", why: blocked ? "journal_rule" : "no_signal" }];
}

/** What the strategy for the chosen mode wants to do now. Pure: it reads the state, the markets and the journal's rules, and changes nothing. */
export function decide(state: AutopilotState, markets: Map<string, PerpMarket>, now: number, view: JournalView): Action[] {
  const actions = state.config.mode === "steady" ? steady(state, markets, now) : active(state, markets, now, view);
  return actions.length ? actions : [{ type: "wait", why: "no_signal" }];
}
