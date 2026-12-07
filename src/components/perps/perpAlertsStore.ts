"use client";

import { useSyncExternalStore } from "react";
import { DEFAULT_PERP_RULES, parsePerpRules, type PerpRules } from "@/lib/perps/rules.ts";

/** The demo perps account and the live one each have their own switch and rules. */
export type PerpScope = "demo" | "live";

export interface PerpAlertsState {
  on: boolean;
  rules: PerpRules;
  /** The signed-in account `fired` belongs to: another account starts with none. */
  owner: string | null;
  /** What has already fired, so a rule tells the person once for a position. */
  fired: string[];
}

const KEYS: Record<PerpScope, string> = { demo: "replay-cotrader-perp-alerts-demo", live: "replay-cotrader-perp-alerts-live" };
const fresh = (): PerpAlertsState => ({ on: false, rules: DEFAULT_PERP_RULES, owner: null, fired: [] });
const FRESH = fresh();
const listeners = new Set<() => void>();
const current: Partial<Record<PerpScope, PerpAlertsState>> = {};

/** The state from what a browser kept: anything not valid is replaced by the default. */
export function readPerpAlerts(raw: string | null): PerpAlertsState {
  const base = fresh();
  if (!raw) return base;
  try {
    const j = JSON.parse(raw) as Partial<PerpAlertsState> | null;
    if (!j || typeof j !== "object") return base;
    return { on: j.on === true, owner: typeof j.owner === "string" ? j.owner : null, rules: j.rules === undefined ? base.rules : parsePerpRules(j.rules), fired: Array.isArray(j.fired) ? j.fired.filter((f): f is string => typeof f === "string").slice(0, 100) : [] };
  } catch {
    return base;
  }
}

function load(scope: PerpScope): PerpAlertsState {
  if (typeof window === "undefined") return FRESH;
  let s = current[scope];
  if (!s) {
    try {
      s = readPerpAlerts(localStorage.getItem(KEYS[scope]));
    } catch {
      s = fresh();
    }
    current[scope] = s;
  }
  return s;
}

/** Changes the state, keeps it in this browser and tells every screen showing it. */
export function setPerpAlerts(scope: PerpScope, patch: Partial<PerpAlertsState>): void {
  const next = { ...load(scope), ...patch };
  current[scope] = next;
  try {
    localStorage.setItem(KEYS[scope], JSON.stringify(next));
  } catch {
    /* kept for this visit only */
  }
  listeners.forEach((l) => l());
}

export function usePerpAlerts(scope: PerpScope): PerpAlertsState {
  return useSyncExternalStore(
    (cb) => {
      listeners.add(cb);
      return () => listeners.delete(cb);
    },
    () => load(scope),
    () => FRESH,
  );
}
