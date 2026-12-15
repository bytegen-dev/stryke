import type { PaperPerpsAccount } from "../perps/paper.ts";
import type { StrategyRules } from "./share.ts";

/**
 * Autopilot: a CoTrader that trades by itself on a practice account, toward a goal the person sets (a budget, a target gain and a deadline), inside limits it cannot change.
 * It runs on paper money on this server, at Hyperliquid's real prices, fees and funding, unless the person turns on real money (`live.ts`).
 */

/** `steady` earns funding on a hedged position (no bet on direction); `active` bets against a crowd that has piled in one way. */
export type Mode = "steady" | "active";


export type Status = "running" | "paused" | "target_hit" | "ended" | "stopped" | "drawdown";

/** The most leverage Autopilot may ever use, whatever is asked. */
export const HARD_MAX_LEVERAGE = 5;
/** What a person may start with, in practice dollars, and the length of a run in days. */
export const BUDGET_RANGE = [100, 100_000] as const;
export const DAYS_RANGE = [3, 90] as const;
export const TARGET_RANGE = [1, 100] as const;

export interface AutopilotConfig {
  /** Practice dollars it starts with. */
  budget: number;
  /** The gain it is working toward, in percent of the budget. */
  targetPct: number;
  days: number;
  mode: Mode;
  /** The strategy's settings. A run started before there were any has none, and uses the defaults. */
  rules?: StrategyRules;
  /** Limits, checked on every order by code outside the strategy. */
  maxLeverage: number;
  /** The most margin one position may use, in percent of the budget. */
  maxPositionPct: number;
  /** It stops and closes everything when equity falls this far (percent) below its best. */
  maxDrawdownPct: number;
  /** Seconds since 1970. */
  startedAt: number;
  deadline: number;
}

/** A hedged position: coin held on the spot side and the same amount short on a perp, so the price cancels out and the funding paid by the longs is what is earned. */
export interface CarryLeg {
  id: string;
  market: string;
  symbol: string;
  /** The value of each side, in dollars. The cash behind the leg is twice this. */
  capital: number;
  openedAt: number;
  fundingAt: number;
  /** Funding received so far: negative when it was paid. */
  funding: number;
  /** Fees paid so far (both sides, opening). */
  fees: number;
}

/** What the screen says about something it did: a code, with the numbers and names to put in the sentence. */
export type EventCode = "opened" | "closed" | "carry_opened" | "carry_closed" | "waited" | "stop" | "trim" | "liquidated" | "drawdown" | "deadline" | "target" | "killed" | "paused" | "resumed" | "failed";

export interface AutopilotEvent {
  /** Seconds since 1970. */
  at: number;
  code: EventCode;
  data: Record<string, string | number>;
}

/** A position Autopilot opened with real money. `size` is 0 until the exchange has been read after the order. */
export interface LiveHolding {
  /** Its share was closed, though the person still holds more of that market. */
  closed?: boolean;
  market: string;
  symbol: string;
  side: "long" | "short";
  leverage: number;
  margin: number;
  size: number;
  openedAt: number;
  /** Where the venue keeps no stop or fill history: what it was up or down when last read, and why Autopilot is closing it. */
  lastPnl?: number;
  exit?: "stop" | "trim";
}

/** Where a real money run places its orders. */
export type Venue = "hyperliquid" | "jupiter" | "strike";

export interface AutopilotState {
  /** Set when the run trades real money on this Hyperliquid wallet. */
  live?: { wallet: string; venue?: Venue; holdings: LiveHolding[]; realized: number; unrealized: number };
  /** The CoTrader that reports this run in its chat, and the language it was started in. */
  agentId?: string;
  locale?: string;
  /** The venue a practice run stands in for. */
  practiceVenue?: "jupiter" | "strike";
  config: AutopilotConfig;
  status: Status;
  account: PaperPerpsAccount;
  carry: CarryLeg[];
  /** Profit put aside when the target was reached: no longer traded. */
  vault: number;
  /** The most equity has been, for the drawdown limit. */
  peakEquity: number;
  /** Newest first. */
  events: AutopilotEvent[];
  /** Seconds. When it last looked at the markets to decide, and when it last settled. */
  lastDecisionAt: number;
  lastRunAt: number;
  /** Counts up, for ids. */
  seq: number;
}

/** The most events kept. */
export const MAX_EVENTS = 100;
