import { evaluatePortfolio, type Alert, type Memory, type Rules } from "../cotrader/rules.ts";
import { parseRules } from "../watch/rules.ts";

/**
 * Alerts and rules for the demo account. They are off until the person turns them on, and they work like the rules on a watched wallet (a stop alert, a trim plan, a give-back
 * alert), counted in demo dollars. They are kept in this browser and checked here while the app is open: the demo account lives on the test network, not on the server.
 */
export interface DemoAlertsState {
  on: boolean;
  /** The person closed the banner on the Demo screen. The switch stays in Settings. */
  hidden: boolean;
  rules: Rules;
  /** The signed-in account `memory` belongs to: another account starts with none. */
  owner: string | null;
  /** What has already fired, so a rule tells the person once for a position. */
  memory: Memory;
}

/** What turning alerts on starts with, until the person sets their own numbers. */
export const DEFAULT_DEMO_RULES: Rules = { stopAlertPct: 30, trims: [{ atGainPct: 100, sellPct: 50 }], giveBackPct: 40 };

export const freshDemoAlerts = (): DemoAlertsState => ({ on: false, hidden: false, rules: DEFAULT_DEMO_RULES, owner: null, memory: { positions: {}, day: null } });

/** The state from what a browser kept: anything that is not valid is replaced by the default, so a stale or edited value never breaks the screen. */
export function readDemoAlerts(raw: string | null): DemoAlertsState {
  const base = freshDemoAlerts();
  if (!raw) return base;
  try {
    const j = JSON.parse(raw) as Partial<DemoAlertsState> | null;
    if (!j || typeof j !== "object") return base;
    const positions: Memory["positions"] = {};
    const stored = j.memory && typeof j.memory === "object" ? (j.memory as Memory).positions : null;
    if (stored && typeof stored === "object") {
      for (const [mint, s] of Object.entries(stored)) {
        if (s && typeof s.peakValue === "number" && Array.isArray(s.fired)) positions[mint] = { peakValue: s.peakValue, fired: s.fired.filter((f) => typeof f === "string").slice(0, 50) };
      }
    }
    return { on: j.on === true, hidden: j.hidden === true, owner: typeof j.owner === "string" ? j.owner : null, rules: j.rules === undefined ? base.rules : parseRules(j.rules), memory: { positions, day: null } };
  } catch {
    return base;
  }
}

export interface DemoPosition {
  mint: string;
  symbol: string;
  /** What it cost, and what it is worth now, in dollars. A position with no price yet is left out by the caller. */
  cost: number;
  value: number;
  openedAt: number;
}

/**
 * The alerts the demo rules call for now, and the memory to keep. The "watching" message a new position gets on a watched wallet is left out: in a demo account the person
 * made each trade themselves. Daily limits do not exist here, so only the rules for each token are checked.
 */
export function checkDemo(positions: DemoPosition[], rules: Rules, memory: Memory, now: number): { alerts: Alert[]; memory: Memory } {
  const out = evaluatePortfolio(
    { positions: positions.map((p) => ({ position: { mint: p.mint, symbol: p.symbol, cost: p.cost, openedAt: p.openedAt }, value: p.value })), resultToday: 0 },
    { ...rules, dailyTarget: undefined, dailyMaxLoss: undefined },
    memory,
    now,
    { unit: "USD" },
  );
  return { alerts: out.alerts.filter((a) => a.kind !== "opened"), memory: { positions: out.memory.positions, day: null } };
}
