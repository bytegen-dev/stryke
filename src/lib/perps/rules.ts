import type { Alert } from "../cotrader/rules.ts";
import type { Preset } from "../rules/presets.ts";

/**
 * Rules for perps (leveraged positions): demo perps and live perps each keep their own, set from their own screen. They tell the person when something they can see for
 * themselves has happened; they never close anything. Percentages of the result are of the margin put in (the return on margin), which is how a perps position is judged.
 */
export interface PerpRules {
  /** Alert when a position is down at least this much of its margin (percent, 30 means -30%). */
  lossPct?: number;
  /** Alert when a position is up at least this much of its margin (percent). */
  profitPct?: number;
  /** Alert when the price is within this share of the liquidation price (percent of the price). */
  liquidationPct?: number;
  /** Alert once for a position that is open with no stop loss. */
  noStop?: boolean;
}

const num = (x: unknown, min: number, max: number): number | undefined => (typeof x === "number" && Number.isFinite(x) && x >= min && x <= max ? x : undefined);

/** Perps rules from whatever was sent, keeping only what is valid, so the result is always safe to store and run. */
export function parsePerpRules(input: unknown): PerpRules {
  const r = (input && typeof input === "object" ? input : {}) as Record<string, unknown>;
  const out: PerpRules = {};
  const loss = num(r.lossPct, 1, 100);
  if (loss !== undefined) out.lossPct = loss;
  const profit = num(r.profitPct, 1, 100_000);
  if (profit !== undefined) out.profitPct = profit;
  const liq = num(r.liquidationPct, 1, 50);
  if (liq !== undefined) out.liquidationPct = liq;
  if (r.noStop === true) out.noStop = true;
  return out;
}

/** What turning perps alerts on starts with. */
export const DEFAULT_PERP_RULES: PerpRules = { lossPct: 30, profitPct: 50, liquidationPct: 10, noStop: true };

/** Our presets for perps. They are starting points, not advice. */
export const PERP_PRESETS: Preset<PerpRules>[] = [
  { id: "perps-balanced", name: "Balanced", builtin: true, rules: DEFAULT_PERP_RULES },
  { id: "perps-tight", name: "Tight leash", builtin: true, rules: { lossPct: 15, profitPct: 30, liquidationPct: 15, noStop: true } },
  { id: "perps-high-leverage", name: "High leverage", builtin: true, rules: { lossPct: 20, liquidationPct: 20, noStop: true } },
  { id: "perps-swing", name: "Swing trades", builtin: true, rules: { lossPct: 40, profitPct: 100, liquidationPct: 8 } },
];

/** Where a person's own perps presets are kept in the browser: shared by the demo and live. */
export const PERP_PRESETS_KEY = "replay-cotrader-presets-perps";

/** One open position as the rules look at it. */
export interface WatchedPerp {
  id: string;
  /** For words: "BTC". */
  symbol: string;
  side: "long" | "short";
  openedAt: number;
  markPx: number | null;
  liquidationPx: number | null;
  stopPx: number | null;
  /** The result as a share of the margin put in, in percent. */
  roePct: number | null;
}

const pct = (n: number) => `${n > 0 ? "+" : ""}${n.toFixed(0)}%`;
const px = (n: number) => (n >= 1000 ? n.toLocaleString("en-US", { maximumFractionDigits: 0 }) : n >= 1 ? n.toFixed(2) : Number(n.toPrecision(3)).toString());

/**
 * The alerts the rules call for now, and the keys that have fired (to keep for the next look). Each rule tells the person once for a position; the keys of positions that are
 * no longer open are dropped, so a position opened later starts fresh. A position already past a line when the alerts are turned on gives its alert on the first look.
 */
export function evaluatePerps(positions: WatchedPerp[], rules: PerpRules, fired: string[], now: number): { alerts: Alert[]; fired: string[] } {
  const keep = new Set(fired.filter((k) => positions.some((p) => k.startsWith(`${p.id}:`))));
  const alerts: Alert[] = [];
  for (const p of positions) {
    const name = `${p.symbol} ${p.side}`;
    const push = (suffix: string, a: Omit<Alert, "key" | "at" | "mint">) => {
      const key = `${p.id}:${suffix}`;
      if (keep.has(key)) return;
      keep.add(key);
      alerts.push({ ...a, key, at: now });
    };
    if (rules.lossPct !== undefined && p.roePct !== null && p.roePct <= -rules.lossPct) {
      push("loss", { kind: "stop", severity: "alert", title: `${name} is down ${Math.abs(p.roePct).toFixed(0)}% of its margin`, body: `Your loss alert is -${rules.lossPct}% of margin. It is at ${pct(p.roePct)} now.` });
    }
    if (rules.profitPct !== undefined && p.roePct !== null && p.roePct >= rules.profitPct) {
      push("profit", { kind: "trim", severity: "warn", title: `${name} is up ${p.roePct.toFixed(0)}% of its margin`, body: `Your profit alert is +${rules.profitPct}% of margin. It is at ${pct(p.roePct)} now.` });
    }
    if (rules.liquidationPct !== undefined && p.markPx !== null && p.liquidationPx !== null && p.markPx > 0) {
      const away = (Math.abs(p.markPx - p.liquidationPx) / p.markPx) * 100;
      if (away <= rules.liquidationPct) {
        push("liquidation", { kind: "liquidation", severity: "alert", title: `${name} is ${away.toFixed(1)}% from liquidation`, body: `The price is ${px(p.markPx)} and it is liquidated at ${px(p.liquidationPx)}. Your alert is at ${rules.liquidationPct}% away.` });
      }
    }
    if (rules.noStop && p.stopPx === null) {
      push("no-stop", { kind: "stop", severity: "warn", title: `${name} has no stop loss`, body: "It is open with no stop loss set. You can add one from the position." });
    }
  }
  return { alerts, fired: [...keep] };
}
