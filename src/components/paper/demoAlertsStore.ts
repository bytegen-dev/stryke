"use client";

import { useSyncExternalStore } from "react";
import { freshDemoAlerts, readDemoAlerts, type DemoAlertsState } from "@/lib/paper/alerts.ts";

const KEY = "replay-cotrader-demo-alerts";
const listeners = new Set<() => void>();
let current: DemoAlertsState = freshDemoAlerts();
let loaded = false;

const load = (): DemoAlertsState => {
  if (!loaded && typeof window !== "undefined") {
    loaded = true;
    try {
      current = readDemoAlerts(localStorage.getItem(KEY));
    } catch {
      /* the default */
    }
  }
  return current;
};

/** Changes the state, keeps it in this browser and tells every screen showing it. */
export function setDemoAlerts(patch: Partial<DemoAlertsState>): void {
  current = { ...load(), ...patch };
  try {
    localStorage.setItem(KEY, JSON.stringify(current));
  } catch {
    /* kept for this visit only */
  }
  listeners.forEach((l) => l());
}

/** Whether the demo account's alerts and rules are on, whether the banner was closed, the rules, and what has already fired. One state for the whole app. */
export function useDemoAlerts(): DemoAlertsState {
  return useSyncExternalStore(
    (cb) => {
      listeners.add(cb);
      return () => listeners.delete(cb);
    },
    load,
    freshDemoAlerts,
  );
}
