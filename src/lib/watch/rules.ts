import type { Rules } from "../cotrader/rules.ts";

/**
 * The rules a new watch starts with. They are starting points, not advice: each one only tells the person when something they can see for themselves has happened, and
 * every number is theirs to change.
 */
export const DEFAULT_RULES: Rules = {
  stopAlertPct: 30,
  trims: [{ atGainPct: 100, sellPct: 50 }],
  giveBackPct: 40,
};

const MAX_TRIMS = 5;

function number(x: unknown, min: number, max: number): number | undefined {
  return typeof x === "number" && Number.isFinite(x) && x >= min && x <= max ? x : undefined;
}

/**
 * Rules from whatever a form sent, keeping only what is valid: percentages between 1 and 100 (a gain for a trim can go higher), amounts above zero, at most five
 * trim levels. Anything else is left out, so the result is always safe to store and run. An empty or unusable input gives no rules (nothing alerts but "watching").
 */
export function parseRules(input: unknown): Rules {
  const r = (input && typeof input === "object" ? input : {}) as Record<string, unknown>;
  const out: Rules = {};
  const stop = number(r.stopAlertPct, 1, 100);
  if (stop !== undefined) out.stopAlertPct = stop;
  const giveBack = number(r.giveBackPct, 1, 100);
  if (giveBack !== undefined) out.giveBackPct = giveBack;
  const target = number(r.dailyTarget, 0.0001, 1_000_000);
  if (target !== undefined) out.dailyTarget = target;
  const loss = number(r.dailyMaxLoss, 0.0001, 1_000_000);
  if (loss !== undefined) out.dailyMaxLoss = loss;
  if (typeof r.depositAlerts === "boolean") out.depositAlerts = r.depositAlerts;
  if (typeof r.holderAlerts === "boolean") out.holderAlerts = r.holderAlerts;
  if (Array.isArray(r.trims)) {
    const seen = new Set<number>();
    const trims: NonNullable<Rules["trims"]> = [];
    for (const t of r.trims.slice(0, MAX_TRIMS)) {
      const x = t as { atGainPct?: unknown; sellPct?: unknown };
      const at = number(x?.atGainPct, 1, 100_000);
      const sell = number(x?.sellPct, 1, 100);
      if (at !== undefined && sell !== undefined && !seen.has(at)) {
        seen.add(at);
        trims.push({ atGainPct: at, sellPct: sell });
      }
    }
    if (trims.length > 0) out.trims = trims.sort((a, b) => a.atGainPct - b.atGainPct);
  }
  return out;
}
