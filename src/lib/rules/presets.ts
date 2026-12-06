import type { Rules } from "../cotrader/rules.ts";
import { parseRules } from "../watch/rules.ts";

/**
 * Rule presets: a named set of rules a person can apply in one step, keep their own of, and share as text. There is one kind of rule per place that has them (`spot` for
 * tokens held, `perps` for leveraged positions), and a preset is only ever applied to its own kind.
 */
export type PresetKind = "spot" | "perps";

export interface Preset<R> {
  id: string;
  name: string;
  rules: R;
  /** One of ours: it cannot be changed or removed. */
  builtin?: boolean;
}

/** Most custom presets kept per kind, and the longest name. */
export const MAX_CUSTOM = 20;
export const MAX_NAME = 40;

/** The text a preset is shared as. `app` and `type` say what it is, so a file meant for something else is not mistaken for one. */
export interface PresetFile<R> {
  app: "stryke-cotrader";
  type: "rule-preset";
  kind: PresetKind;
  name: string;
  rules: R;
}

export const cleanName = (name: unknown): string => (typeof name === "string" ? name.replace(/\s+/g, " ").trim().slice(0, MAX_NAME) : "");

/** Our presets for tokens held (watched wallets and the demo account). They are starting points, not advice. */
export const SPOT_PRESETS: Preset<Rules>[] = [
  { id: "spot-balanced", name: "Balanced", builtin: true, rules: { stopAlertPct: 30, trims: [{ atGainPct: 100, sellPct: 50 }], giveBackPct: 40 } },
  {
    id: "spot-careful",
    name: "Careful",
    builtin: true,
    rules: { stopAlertPct: 15, trims: [{ atGainPct: 50, sellPct: 30 }, { atGainPct: 100, sellPct: 50 }], giveBackPct: 25 },
  },
  { id: "spot-let-it-run", name: "Let it run", builtin: true, rules: { stopAlertPct: 50, trims: [{ atGainPct: 300, sellPct: 25 }], giveBackPct: 60 } },
  {
    id: "spot-quick-flips",
    name: "Quick flips",
    builtin: true,
    rules: { stopAlertPct: 10, trims: [{ atGainPct: 25, sellPct: 50 }, { atGainPct: 50, sellPct: 50 }], giveBackPct: 20 },
  },
];

/** A preset as text to share. */
export function exportPreset<R>(kind: PresetKind, name: string, rules: R): string {
  const file: PresetFile<R> = { app: "stryke-cotrader", type: "rule-preset", kind, name: cleanName(name) || "Preset", rules };
  return JSON.stringify(file, null, 2);
}

export type Imported<R> = { ok: true; name: string; rules: R } | { ok: false; error: string };

/** A preset from pasted text, or a plain sentence saying what is wrong. Only valid rules are kept (`clean` drops anything else), and a preset for another kind is refused. */
export function importPreset<R>(kind: PresetKind, text: string, clean: (rules: unknown) => R): Imported<R> {
  let j: unknown;
  try {
    j = JSON.parse(text);
  } catch {
    return { ok: false, error: "That is not a preset. Paste the text a preset was exported as." };
  }
  const f = (j && typeof j === "object" ? j : {}) as Partial<PresetFile<unknown>>;
  if (f.app !== "stryke-cotrader" || f.type !== "rule-preset") return { ok: false, error: "That is not a Stryke rule preset." };
  if (f.kind !== kind) return { ok: false, error: `That preset is for ${f.kind === "perps" ? "perps" : "spot"} rules, not ${kind === "perps" ? "perps" : "spot"}.` };
  return { ok: true, name: cleanName(f.name) || "Imported preset", rules: clean(f.rules) };
}

/** A name not already taken by one of `names`: "Mine", then "Mine 2", "Mine 3". */
export function freeName(name: string, names: string[]): string {
  const base = cleanName(name) || "Preset";
  const taken = new Set(names.map((n) => n.toLowerCase()));
  if (!taken.has(base.toLowerCase())) return base;
  for (let i = 2; ; i++) {
    const next = `${base.slice(0, MAX_NAME - String(i).length - 1)} ${i}`;
    if (!taken.has(next.toLowerCase())) return next;
  }
}

/** The custom presets from what a browser kept, dropping anything that is not valid. */
export function readCustom<R>(raw: string | null, clean: (rules: unknown) => R): Preset<R>[] {
  if (!raw) return [];
  try {
    const list = JSON.parse(raw) as unknown;
    if (!Array.isArray(list)) return [];
    const out: Preset<R>[] = [];
    for (const p of list.slice(0, MAX_CUSTOM)) {
      const x = p as { id?: unknown; name?: unknown; rules?: unknown } | null;
      const name = cleanName(x?.name);
      if (x && typeof x.id === "string" && x.id && name) out.push({ id: x.id.slice(0, 40), name, rules: clean(x.rules) });
    }
    return out;
  } catch {
    return [];
  }
}

/** Where a person's own presets for tokens held are kept in the browser: shared by watched wallets and the demo account. */
export const SPOT_PRESETS_KEY = "replay-cotrader-presets-spot";

export const cleanSpot = (x: unknown): Rules => parseRules(x);
