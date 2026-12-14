import type { PerpMarket } from "../perps/markets.ts";
import { viewAccount, type PositionView } from "../perps/paper.ts";
import { carryResult } from "./carry.ts";
import { liveEquity } from "./live.ts";
import { equityOf, progressPct } from "./engine.ts";
import { planFor, type Plan } from "./plan.ts";
import type { AutopilotConfig, AutopilotEvent, Status } from "./types.ts";
import type { AutopilotState } from "./types.ts";

/** A run as the screen shows it, at the markets' prices now. Plain numbers and text: safe to send as JSON. */
export interface RunView {
  config: AutopilotConfig;
  plan: Plan;
  status: Status;
  /** Practice dollars: the run's worth now (not counting the vault), the profit put aside, and the gain over the budget in percent, vault included. */
  equity: number;
  vault: number;
  gainPct: number;
  /** How far toward the target, in percent of the target (can be negative, and passes 100 when reached). */
  progressPct: number;
  /** How far equity is below its best, in percent. */
  drawdownPct: number;
  cash: number;
  positions: Pick<PositionView, "id" | "symbol" | "side" | "leverage" | "marginIn" | "entryPx" | "markPx" | "unrealizedPnl" | "roePct" | "stopPx" | "liquidationPx" | "openedAt">[];
  carry: { id: string; symbol: string; capital: number; funding: number; result: number; openedAt: number }[];
  events: AutopilotEvent[];
  /** Finished directional trades: how many, and how many gained. */
  closed: { total: number; wins: number };
  lastRunAt: number;
  /** The wallet when it trades real money. */
  wallet: string | null;
  /** The CoTrader that reports it, when one was chosen. */
  agentId: string | null;
}

const round = (n: number, digits = 2) => Number(n.toFixed(digits));

/** The screen's view of a run. Pure: the markets are passed in (an empty map prices nothing, and the open positions then show no mark). */
export function viewRun(state: AutopilotState, markets: Map<string, PerpMarket>): RunView {
  const acc = viewAccount(state.account, markets);
  const equity = state.live ? liveEquity(state) : equityOf(state, markets);
  const c = state.config;
  return {
    config: c,
    plan: planFor(c.targetPct, c.days),
    status: state.status,
    equity: round(equity),
    vault: round(state.vault),
    gainPct: round(((equity + state.vault - c.budget) / c.budget) * 100, 1),
    progressPct: round(progressPct(state, equity), 0),
    drawdownPct: round(Math.max(0, ((state.peakEquity - equity) / state.peakEquity) * 100), 1),
    cash: round(state.account.balance),
    positions: acc.positions.map((p) => ({ id: p.id, symbol: p.symbol, side: p.side, leverage: p.leverage, marginIn: round(p.marginIn), entryPx: p.entryPx, markPx: p.markPx, unrealizedPnl: p.unrealizedPnl === null ? null : round(p.unrealizedPnl), roePct: p.roePct === null ? null : round(p.roePct, 1), stopPx: p.stopPx, liquidationPx: p.liquidationPx, openedAt: p.openedAt })),
    carry: state.carry.map((l) => ({ id: l.id, symbol: l.symbol, capital: round(l.capital), funding: round(l.funding, 4), result: round(carryResult(l, markets.get(l.market)), 4), openedAt: l.openedAt })),
    events: state.events.slice(0, 40),
    closed: { total: state.account.history.length, wins: state.account.history.filter((t) => t.pnl > 0).length },
    lastRunAt: state.lastRunAt,
    wallet: state.live?.wallet ?? null,
    agentId: state.agentId ?? null,
    ...(state.live ? { positions: state.live.holdings.map((h) => ({ id: h.market, symbol: h.symbol, side: h.side, leverage: h.leverage, marginIn: round(h.margin), entryPx: 0, markPx: markets.get(h.market)?.markPx ?? null, unrealizedPnl: null, roePct: null, stopPx: null, liquidationPx: null, openedAt: h.openedAt })) } : {}),
  };
}
