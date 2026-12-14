import type { Mode } from "./types.ts";

/**
 * A strategy's settings, as whole percents, and the text it is shared as. An imported strategy is someone else's text, so every number is checked against the same ranges as
 * a typed one, and none of them can go past Autopilot's own limits (the guard and the leverage cap are not settings).
 */
export const RULE_RANGES = {
  /** Steady: the funding a year that is worth hedging. */
  openApr: [3, 50, 8],
  /** Active: how far from zero funding must be, a year, and how far the price must have moved in a day. */
  crowdApr: [20, 200, 40],
  crowdMove: [1, 20, 3],
  /** Active: the stop and the take-profit, in percent of a position's margin. */
  stopPct: [5, 50, 25],
  takePct: [10, 200, 40],
  /** The most margin one position may use, in percent of the budget, and the fall from the best at which it stops. */
  positionPct: [5, 30, 30],
  drawdownPct: [2, 10, 10],
} as const;

export type RuleKey = keyof typeof RULE_RANGES;
export type StrategyRules = Record<RuleKey, number>;

export const RULE_KEYS = Object.keys(RULE_RANGES) as RuleKey[];
export const DEFAULT_RULES = Object.fromEntries(RULE_KEYS.map((k) => [k, RULE_RANGES[k][2]])) as StrategyRules;
/** The settings each mode shows. */
export const MODE_RULES: Record<Mode, RuleKey[]> = { steady: ["openApr", "drawdownPct"], active: ["crowdApr", "crowdMove", "stopPct", "takePct", "positionPct", "drawdownPct"] };

/** The settings from what was sent: a missing one takes its default, and null means one of them is not a whole number inside its range. */
export function cleanRules(input: unknown): StrategyRules | null {
  if (input === undefined || input === null) return { ...DEFAULT_RULES };
  if (typeof input !== "object") return null;
  const rules = { ...DEFAULT_RULES };
  for (const k of RULE_KEYS) {
    const v = (input as Record<string, unknown>)[k];
    if (v === undefined) continue;
    const [min, max] = RULE_RANGES[k];
    if (typeof v !== "number" || !Number.isInteger(v) || v < min || v > max) return null;
    rules[k] = v;
  }
  return rules;
}

export function exportStrategy(mode: Mode, rules: StrategyRules = DEFAULT_RULES): string {
  return JSON.stringify({ stryke: "strategy", v: 1, mode, rules }, null, 2);
}

/** A shared strategy read back, or null when the text is not one. */
export function importStrategy(text: string): { mode: Mode; rules: StrategyRules } | null {
  if (text.length > 2000) return null;
  try {
    const s = JSON.parse(text.trim()) as { stryke?: unknown; v?: unknown; mode?: unknown; rules?: unknown };
    if (s?.stryke !== "strategy" || s.v !== 1 || (s.mode !== "steady" && s.mode !== "active")) return null;
    const rules = cleanRules(s.rules);
    return rules && { mode: s.mode, rules };
  } catch {
    return null;
  }
}
