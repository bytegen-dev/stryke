import type { PerpMarket } from "../perps/markets.ts";
import { MIN_NOTIONAL } from "../perps/paper.ts";
import type { AutopilotState } from "./types.ts";

/** Autopilot holds at most this many directional positions and one hedged position at a time. */
export const MAX_AUTOPILOT_POSITIONS = 2;
export const MAX_CARRY_LEGS = 1;
/** The most of the budget all open margin may add up to, in percent. */
export const MAX_EXPOSURE_PCT = 60;
/** The most of the budget one hedged position may be worth on each side, in percent. */
export const MAX_CARRY_PCT = 45;

/** Why an order was refused. */
export type Block = "not_running" | "leverage" | "size" | "positions" | "exposure" | "cash" | "market";

/**
 * The limits, checked on every order whatever strategy sent it. They are plain code outside the strategy and outside any model, so nothing the strategy "decides" can go past
 * them. Returns the reason an order is refused, or null when it may go ahead.
 */
export function vetOpen(state: AutopilotState, order: { leverage: number; margin: number }, market: PerpMarket | undefined): Block | null {
  const c = state.config;
  if (state.status !== "running") return "not_running";
  if (!market || market.dex !== "") return "market";
  if (order.leverage > c.maxLeverage || order.leverage > market.maxLeverage || order.leverage < 1) return "leverage";
  if (order.margin * order.leverage < MIN_NOTIONAL) return "size";
  if (order.margin > (c.maxPositionPct / 100) * c.budget + 1e-6) return "size";
  if (state.account.positions.length >= MAX_AUTOPILOT_POSITIONS) return "positions";
  const used = state.account.positions.reduce((s, p) => s + p.marginIn, 0);
  if (used + order.margin > (MAX_EXPOSURE_PCT / 100) * c.budget + 1e-6) return "exposure";
  if (order.margin > state.account.balance) return "cash";
  return null;
}

/** The same for a hedged position: it ties up twice its value in cash. */
export function vetCarry(state: AutopilotState, capital: number, market: PerpMarket | undefined): Block | null {
  const c = state.config;
  if (state.status !== "running") return "not_running";
  if (!market || market.dex !== "") return "market";
  if (state.carry.length >= MAX_CARRY_LEGS) return "positions";
  if (capital * 2 < MIN_NOTIONAL || capital > (MAX_CARRY_PCT / 100) * c.budget + 1e-6) return "size";
  if (capital * 2 * 1.01 > state.account.balance) return "cash";
  return null;
}
