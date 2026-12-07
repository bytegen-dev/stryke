"use client";

import { useMemo, useSyncExternalStore } from "react";
import type { StoredAlert } from "@/lib/watch/types.ts";

/**
 * The alerts the demo rules have raised, kept in this browser so they show on the Alerts screen and in the bell beside the real ones. They cannot live on the server:
 * the demo account is on the test network. Each one has a negative number, so it can never be taken for a server alert (those count up from 1).
 */
const KEY = "replay-cotrader-demo-feed";
const MAX = 50;

interface Feed {
  alerts: StoredAlert[];
  /** Demo alerts at or before this time (seconds) have been looked at. */
  seenAt: number;
  /** Put away one at a time with their X. */
  dismissed: number[];
  /** Looked at one at a time (the coin or market in the alert was opened): no longer new, but still on the Alerts screen. */
  read: number[];
}

const EMPTY: Feed = { alerts: [], seenAt: 0, dismissed: [], read: [] };
const listeners = new Set<() => void>();
let current: Feed = EMPTY;
let loaded = false;

const load = (): Feed => {
  if (!loaded && typeof window !== "undefined") {
    loaded = true;
    try {
      const j = JSON.parse(localStorage.getItem(KEY) ?? "null") as Partial<Feed> | null;
      if (j && Array.isArray(j.alerts)) {
        current = {
          alerts: j.alerts.filter((a) => a && typeof a.id === "number" && a.id < 0 && typeof a.title === "string" && typeof a.at === "number").slice(0, MAX),
          seenAt: typeof j.seenAt === "number" ? j.seenAt : 0,
          dismissed: Array.isArray(j.dismissed) ? j.dismissed.filter((x): x is number => typeof x === "number") : [],
          read: Array.isArray(j.read) ? j.read.filter((x): x is number => typeof x === "number") : [],
        };
      }
    } catch {
      /* an empty feed */
    }
  }
  return current;
};

const save = (next: Feed) => {
  current = next;
  try {
    localStorage.setItem(KEY, JSON.stringify(next));
  } catch {
    /* kept for this visit only */
  }
  listeners.forEach((l) => l());
};

/** Adds what the rules just raised for the signed-in account `owner`, newest first. The same alert (same key and time) is never added twice. */
export function addDemoFeed(owner: string, raised: { key: string; kind: StoredAlert["kind"]; mint?: string; severity: StoredAlert["severity"]; title: string; body: string; at: number; link?: string; ticker?: string }[]): void {
  const feed = load();
  const fresh = raised.filter((r) => !feed.alerts.some((a) => a.key === r.key && a.at === r.at));
  if (fresh.length === 0) return;
  const added = fresh.map((r, i): StoredAlert => ({ ...r, id: -(r.at * 1000 + ((feed.alerts.length + i) % 1000)), accountId: owner, watchId: "demo", read: false }));
  save({ ...feed, alerts: [...added, ...feed.alerts].slice(0, MAX) });
}

export const markDemoSeen = (): void => {
  const feed = load();
  const newest = feed.alerts.reduce((m, a) => Math.max(m, a.at), 0);
  if (newest > feed.seenAt) save({ ...feed, seenAt: newest });
};

export const readDemoAlert = (id: number): void => {
  const feed = load();
  if (!feed.read.includes(id)) save({ ...feed, read: [...feed.read, id].slice(-MAX) });
};

export const dismissDemoAlert = (id: number): void => {
  const feed = load();
  if (!feed.dismissed.includes(id)) save({ ...feed, dismissed: [...feed.dismissed, id].slice(-MAX) });
};

/** The feed of one signed-in account. The browser keeps one list, so what another account raised here, or what was kept before alerts were tagged, is left out. */
export function useDemoFeed(owner: string | null): Feed {
  const all = useSyncExternalStore(
    (cb) => {
      listeners.add(cb);
      return () => listeners.delete(cb);
    },
    load,
    () => EMPTY,
  );
  return useMemo(() => ({ ...all, alerts: owner === null ? [] : all.alerts.filter((a) => a.accountId === owner) }), [all, owner]);
}
