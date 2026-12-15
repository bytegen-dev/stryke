import { BUDGET_RANGE, DAYS_RANGE, HARD_MAX_LEVERAGE, TARGET_RANGE, type Mode } from "./types.ts";
import { cleanRules, type StrategyRules } from "./share.ts";

/** How hard a goal is, by the gain it needs in a month: what would have to go right. */
export type Tier = "realistic" | "ambitious" | "extreme";

export interface Plan {
  /** The target scaled to 30 days, in percent. */
  monthlyPct: number;
  tier: Tier;
  /** The most leverage Autopilot will use for a goal this hard. */
  maxLeverage: number;
  /** True when steady mode could be expected to reach it: funding carry earns a few percent a month at best. */
  steadyCanReach: boolean;
}

/** Steady mode's rough ceiling, in percent a month, for the readout: funding carry rarely earns more than this. */
export const STEADY_CEILING_MONTHLY = 4;

/**
 * What a goal asks for. A target is only a goal: nothing guarantees it, and the harder it is, the more of the budget is at risk. This sets how much leverage Autopilot is allowed
 * (more for a harder goal, never above the hard cap) and tells the person how realistic it is, in a tier, before they start.
 */
export function planFor(targetPct: number, days: number): Plan {
  const monthlyPct = (targetPct * 30) / Math.max(days, 1);
  const tier: Tier = monthlyPct <= 10 ? "realistic" : monthlyPct <= 25 ? "ambitious" : "extreme";
  const maxLeverage = Math.min(HARD_MAX_LEVERAGE, tier === "realistic" ? 2 : tier === "ambitious" ? 3 : HARD_MAX_LEVERAGE);
  return { monthlyPct: Math.round(monthlyPct * 10) / 10, tier, maxLeverage, steadyCanReach: monthlyPct <= STEADY_CEILING_MONTHLY };
}

export interface StartInput {
  budget: number;
  targetPct: number;
  days: number;
  mode: Mode;
  rules?: StrategyRules;
  /** A Hyperliquid wallet: the run then trades real money. */
  wallet?: string;
  /** Real money on another venue, which needs no wallet typed in. */
  venue?: "jupiter" | "strike";
}

/** A start request from what a person sent, or a short sentence saying what is wrong. Never throws. */
export function cleanStart(input: unknown): { ok: true; value: StartInput } | { ok: false; error: string } {
  const a = (input && typeof input === "object" ? input : {}) as Record<string, unknown>;
  const num = (v: unknown) => (typeof v === "number" ? v : typeof v === "string" && v.trim() ? Number(v.trim()) : NaN);
  const budget = num(a.budget);
  const targetPct = num(a.targetPct);
  const days = num(a.days);
  const mode = a.mode === "steady" || a.mode === "active" ? a.mode : null;
  const wallet = typeof a.wallet === "string" && a.wallet.trim() ? a.wallet.trim() : null;
  if (wallet && !/^0x[0-9a-fA-F]{40}$/.test(wallet)) return { ok: false, error: "That is not a wallet address." };
  const venue = a.venue === "jupiter" || a.venue === "strike" ? a.venue : null;
  const real = Boolean(wallet) || venue !== null;
  if (real && mode !== "active") return { ok: false, error: "Live trading uses Active mode." };
  // Real money has no ceiling of ours: the person chooses, and it must be in their account.
  if (!Number.isFinite(budget) || budget < BUDGET_RANGE[0] || (!real && budget > BUDGET_RANGE[1])) return { ok: false, error: `The budget is $${BUDGET_RANGE[0]} to $${BUDGET_RANGE[1].toLocaleString("en-US")}.` };
  if (!Number.isFinite(targetPct) || targetPct < TARGET_RANGE[0] || targetPct > TARGET_RANGE[1]) return { ok: false, error: `The target is ${TARGET_RANGE[0]}% to ${TARGET_RANGE[1]}%.` };
  if (!Number.isInteger(days) || days < DAYS_RANGE[0] || days > DAYS_RANGE[1]) return { ok: false, error: `The time is ${DAYS_RANGE[0]} to ${DAYS_RANGE[1]} days.` };
  if (!mode) return { ok: false, error: 'Choose "steady" or "active".' };
  const rules = cleanRules(a.rules);
  if (!rules) return { ok: false, error: "One of the strategy settings is out of range." };
  return { ok: true, value: { budget: Math.round(budget * 100) / 100, targetPct: Math.round(targetPct * 10) / 10, days, mode, ...(a.rules ? { rules } : {}), ...(venue ? { venue } : wallet ? { wallet } : {}) } };
}
