import type { NativeSymbol } from "../chain/chains.ts";
import { shortMint } from "../format.ts";
import type { HolderState } from "../watch/holderWatch.ts";

/**
 * The CoTrader's brain: your positions and your own rules go in, the alerts those rules call for come out. It is plain logic, with no network and no clock of its
 * own (the caller says what a position is worth and what time it is), so every rule is tested on its own.
 *
 * The alerts hold you to what you set. They say "your rule was +100%, this is at +112%", not "you should sell": the rules are yours, the engine only notices when one
 * is met. Each rule fires once for a position (a trim level, the stop, the give-back), so a coin hovering around a line does not send ten alerts, and the state
 * that remembers what has fired is passed in and handed back, so it can be kept between runs.
 *
 * Amounts are in one unit the person picked: dollars, or the chain's own coin (SOL, ETH, BNB — whichever the watch's chain counts in). The engine compares and adds them
 * and never converts, so a watch's rules are always in its own chain's money (see chains.ts).
 */

export type Unit = "USD" | NativeSymbol;

export interface Position {
  mint: string;
  /** The coin's ticker, for words. The address, shortened, is used when there is none. */
  symbol?: string;
  /** What the tokens still held cost, in the unit. Zero for tokens that were given (an airdrop): the percentage rules cannot apply to those. */
  cost: number;
  /** When the position opened, seconds since 1970. */
  openedAt: number;
}

export interface Rules {
  /** Alert when a position is down at least this much from what it cost (percent, 30 means -30%). */
  stopAlertPct?: number;
  /** Alert at each gain with the share you planned to sell there (percent). When a jump passes several levels at once, the highest one is the alert. */
  trims?: { atGainPct: number; sellPct: number }[];
  /** Alert when a position that was in profit has given back this share of its best profit (percent). Arms again when it makes a new high. */
  giveBackPct?: number;
  /** Alert when today's result (realized and open) reaches this profit. */
  dailyTarget?: number;
  /** Alert when today's result falls to a loss of this much (a positive number). */
  dailyMaxLoss?: number;
  /** Alert when SOL or a stablecoin arrives in the wallet. On unless it is set to false, so wallets that were watched before this rule existed have it on too. */
  depositAlerts?: boolean;
  /** Alert when one of the biggest wallets holding a token the person holds has sold off most of its tokens. On unless it is set to false. */
  holderAlerts?: boolean;
}

/** What is remembered about one position between runs. */
export interface PositionState {
  /** The most it has been worth since it was first watched. */
  peakValue: number;
  /** The alerts already sent for it. */
  fired: string[];
}

/** What is remembered about the day between runs. */
export interface DayState {
  /** Which day it is for (see `dayKey`). A new day starts clean. */
  day: string;
  fired: string[];
}

export type AlertKind = "opened" | "stop" | "trim" | "give-back" | "daily-target" | "daily-loss" | "deposit" | "liquidation" | "holder-sell";

export interface Alert {
  /** Unique for what the alert is about, so storing the same alert twice can be refused: "<mint>:stop", "<mint>:trim:100", "day:2026-11-25:target". */
  key: string;
  kind: AlertKind;
  mint?: string;
  /** How much it should interrupt: "info" can wait, "warn" is worth looking at, "alert" is a limit being hit. */
  severity: "info" | "warn" | "alert";
  title: string;
  body: string;
  /** Seconds since 1970. */
  at: number;
}

export interface Options {
  unit: Unit;
  /** The person's time zone as minutes ahead of UTC, so "today" ends at their midnight. Default 0. */
  utcOffsetMinutes?: number;
}

/** An amount in words, in the unit it is counted in: "1.25 SOL", "0.042 ETH", "$1,234". */
export function money(amount: number, unit: Unit): string {
  if (!Number.isFinite(amount)) return unit === "USD" ? "$0" : `0 ${unit}`;
  const sign = amount < 0 ? "-" : "";
  const n = Math.abs(amount);
  if (unit === "USD") return `${sign}$${n >= 100 ? Math.round(n).toLocaleString("en-US") : n.toFixed(2)}`;
  return `${sign}${n >= 0.1 ? n.toFixed(2) : n.toFixed(3)} ${unit}`;
}

const pct = (n: number) => `${n >= 0 ? "+" : "-"}${Math.abs(n).toFixed(0)}%`;
const name = (p: Position) => p.symbol ?? shortMint(p.mint);

/** The day a time falls in for the person, as "2026-11-25". */
export function dayKey(now: number, utcOffsetMinutes = 0): string {
  return new Date((now + utcOffsetMinutes * 60) * 1000).toISOString().slice(0, 10);
}

/**
 * Checks one position against the rules. `value` is what the tokens held are worth now. `state` is what was remembered about the position, or null the first
 * time it is seen (that is when "now watching" is sent). Returns the alerts that are new, and the state to keep.
 */
export function evaluatePosition(position: Position, value: number, rules: Rules, state: PositionState | null, now: number, opts: Options): { alerts: Alert[]; state: PositionState } {
  const alerts: Alert[] = [];
  const fired = new Set(state?.fired ?? []);
  let peakValue = state ? state.peakValue : value;
  const sym = name(position);
  const { unit } = opts;
  const push = (a: Omit<Alert, "mint" | "at">) => alerts.push({ ...a, mint: position.mint, at: now });
  const k = (suffix: string) => `${position.mint}:${suffix}`;

  // A new high arms the give-back alert again: it is about falling from the latest peak.
  if (state && value > peakValue) fired.delete(k("give-back"));
  peakValue = Math.max(peakValue, value);

  if (!state) {
    fired.add(k("opened"));
    const gain = position.cost > 0 ? ` (${pct(((value - position.cost) / position.cost) * 100)})` : "";
    push({
      key: k("opened"),
      kind: "opened",
      severity: "info",
      title: `Watching ${sym}`,
      body: position.cost > 0 ? `You put in ${money(position.cost, unit)}. It is worth ${money(value, unit)} now${gain}.` : `You hold ${money(value, unit)} of it that cost nothing (received, not bought).`,
    });
  }

  // The percentage rules need a cost to measure from.
  if (position.cost > 0) {
    const gainPct = ((value - position.cost) / position.cost) * 100;

    if (rules.stopAlertPct !== undefined && gainPct <= -rules.stopAlertPct && !fired.has(k("stop"))) {
      fired.add(k("stop"));
      push({
        key: k("stop"),
        kind: "stop",
        severity: "alert",
        title: `${sym} is down ${Math.abs(gainPct).toFixed(0)}%`,
        body: `Your stop alert is -${rules.stopAlertPct}%. It is worth ${money(value, unit)} against ${money(position.cost, unit)} put in, a loss of ${money(position.cost - value, unit)}.`,
      });
    }

    const crossed = (rules.trims ?? []).filter((t) => gainPct >= t.atGainPct && !fired.has(k(`trim:${t.atGainPct}`))).sort((a, b) => b.atGainPct - a.atGainPct);
    if (crossed.length > 0) {
      for (const t of crossed) fired.add(k(`trim:${t.atGainPct}`));
      const top = crossed[0];
      push({
        key: k(`trim:${top.atGainPct}`),
        kind: "trim",
        severity: "warn",
        title: `${sym} reached ${pct(top.atGainPct)}`,
        body: `You planned to sell ${top.sellPct}% at ${pct(top.atGainPct)}, about ${money((value * top.sellPct) / 100, unit)} of it. It is at ${pct(gainPct)} now.`,
      });
    }

    const peakProfit = peakValue - position.cost;
    if (rules.giveBackPct !== undefined && peakProfit > 0 && !fired.has(k("give-back"))) {
      const gaveBack = ((peakProfit - (value - position.cost)) / peakProfit) * 100;
      if (gaveBack >= rules.giveBackPct) {
        fired.add(k("give-back"));
        push({
          key: k("give-back"),
          kind: "give-back",
          severity: "warn",
          title: `${sym} has given back ${Math.min(gaveBack, 100).toFixed(0)}% of its profit`,
          body: `At its best it was up ${money(peakProfit, unit)} (${pct((peakProfit / position.cost) * 100)}). It is ${money(value - position.cost, unit)} now. Your rule was ${rules.giveBackPct}%.`,
        });
      }
    }
  }

  return { alerts, state: { peakValue, fired: [...fired] } };
}

/** Checks today's result (realized plus open, in the unit) against the daily target and the daily loss limit. A new day starts with nothing fired. */
export function evaluateDay(resultToday: number, rules: Rules, state: DayState | null, now: number, opts: Options): { alerts: Alert[]; state: DayState } {
  const day = dayKey(now, opts.utcOffsetMinutes ?? 0);
  const fired = new Set(state && state.day === day ? state.fired : []);
  const alerts: Alert[] = [];
  const { unit } = opts;
  if (rules.dailyTarget !== undefined && resultToday >= rules.dailyTarget && !fired.has("target")) {
    fired.add("target");
    alerts.push({ key: `day:${day}:target`, kind: "daily-target", severity: "info", title: "You reached your target for today", body: `You set ${money(rules.dailyTarget, unit)}. Today so far: ${money(resultToday, unit)}.`, at: now });
  }
  if (rules.dailyMaxLoss !== undefined && resultToday <= -rules.dailyMaxLoss && !fired.has("loss")) {
    fired.add("loss");
    alerts.push({
      key: `day:${day}:loss`,
      kind: "daily-loss",
      severity: "alert",
      title: "You hit your loss limit for today",
      body: `You set a limit of ${money(rules.dailyMaxLoss, unit)}. Today so far: ${money(resultToday, unit)}. You made this rule to stop yourself chasing losses.`,
      at: now,
    });
  }
  return { alerts, state: { day, fired: [...fired] } };
}

/** What the engine remembers about a person: each position's state, and the day's. */
export interface Memory {
  positions: Record<string, PositionState>;
  day: DayState | null;
  /** The biggest wallets tracked for each token held, by token address, with the most each has held (see watch/holderWatch.ts). */
  holders?: Record<string, HolderState>;
}

export interface PortfolioInput {
  positions: { position: Position; value: number }[];
  /** Today's result, realized and open, in the unit. */
  resultToday: number;
}

/**
 * Everything at once: each position, then the day. Positions that are no longer held drop out of the memory (so a coin bought again later starts fresh).
 * Returns the new alerts, in the order they were found, and the memory to keep for the next run.
 */
export function evaluatePortfolio(input: PortfolioInput, rules: Rules, memory: Memory, now: number, opts: Options): { alerts: Alert[]; memory: Memory } {
  const alerts: Alert[] = [];
  const positions: Record<string, PositionState> = {};
  for (const { position, value } of input.positions) {
    const r = evaluatePosition(position, value, rules, memory.positions[position.mint] ?? null, now, opts);
    alerts.push(...r.alerts);
    positions[position.mint] = r.state;
  }
  const day = evaluateDay(input.resultToday, rules, memory.day, now, opts);
  alerts.push(...day.alerts);
  return { alerts, memory: { positions, day: day.state } };
}
