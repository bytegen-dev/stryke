"use client";

import { usePathname } from "next/navigation";
import { useCallback, useEffect, useRef, useState } from "react";
import { dismissDemoAlert, markDemoSeen, readDemoAlert, useDemoFeed } from "@/components/paper/demoFeedStore";
import { newestAlertId, unseenAlerts } from "@/lib/watch/unseen.ts";
import type { StoredAlert } from "@/lib/watch/types.ts";

/**
 * Where this browser remembers the newest alert each account has looked at. One place per account: alert numbers are shared by every account, so a single place let
 * one account's Alerts screen move the mark back below another's newer alerts, and they came back as new. (The pop-ups keep their own place, in ToastHost.)
 */
const READ_KEY = "replay-cotrader-alerts-read";
const keyFor = (account: string) => `${READ_KEY}:${account}`;
const POLL_MS = 30_000;

const readStored = (key: string): number | null => {
  try {
    const v = localStorage.getItem(key);
    return v === null || !Number.isFinite(Number(v)) ? null : Number(v);
  } catch {
    return null;
  }
};

const readDismissed = (key: string): number[] => {
  try {
    const v: unknown = JSON.parse(localStorage.getItem(`${key}:dismissed`) ?? "[]");
    return Array.isArray(v) ? v.filter((x): x is number => typeof x === "number") : [];
  } catch {
    return [];
  }
};

/**
 * The latest alerts and how many of them the person has not looked at. Looking means opening the Alerts screen, or closing the small list in the header. It asks the
 * server every half minute while the page is in view; nothing is read before `enabled`. What has been looked at is kept in this browser.
 */
export function useUnseenAlerts(account: string | null): { alerts: StoredAlert[]; unseen: StoredAlert[]; now: number; markSeen: () => void; dismiss: (id: number) => void; read: (id: number) => void } {
  const enabled = account !== null;
  const key = account === null ? null : keyFor(account);
  const pathname = usePathname();
  const demo = useDemoFeed(account);
  const demoCount = demo.alerts.length;
  const [alerts, setAlerts] = useState<StoredAlert[]>([]);
  const [now, setNow] = useState(() => Math.floor(Date.now() / 1000));
  const [seenUpTo, setSeenUpTo] = useState<number | null>(null);
  const latest = useRef<StoredAlert[]>([]);
  const seen = useRef<number | null>(null);
  /** New alerts put away one at a time with their X, before the rest are marked read. */
  const [dismissed, setDismissed] = useState<number[]>([]);

  // The mark only moves forward: looking at an older list (a tab that has not caught up) never brings alerts back as new.
  const remember = useCallback(
    (id: number) => {
      if (key === null) return;
      const next = Math.max(id, seen.current ?? 0, readStored(key) ?? 0);
      seen.current = next;
      setSeenUpTo(next);
      try {
        localStorage.setItem(key, String(next));
      } catch {
        /* not remembered: the next page load starts again from the newest */
      }
    },
    [key],
  );

  const markSeen = useCallback(() => remember(newestAlertId(latest.current)), [remember]);

  const dismiss = useCallback(
    (id: number) => {
      if (key === null) return;
      setDismissed((d) => {
        // Only the ones still above the mark are worth keeping; the rest are read anyway.
        const next = [...new Set([...d, id])].filter((x) => x > (seen.current ?? 0));
        try {
          localStorage.setItem(`${key}:dismissed`, JSON.stringify(next));
        } catch {
          /* put away for now only */
        }
        return next;
      });
    },
    [key],
  );

  // What was remembered for this account, and a change made in another tab.
  useEffect(() => {
    seen.current = null;
    latest.current = [];
    const id = setTimeout(() => {
      setAlerts([]);
      seen.current = key === null ? null : readStored(key);
      setSeenUpTo(seen.current);
      setDismissed(key === null ? [] : readDismissed(key));
    }, 0);
    if (key === null) return () => clearTimeout(id);
    const onStorage = (e: StorageEvent) => {
      if (e.key === key) {
        seen.current = readStored(key);
        setSeenUpTo(seen.current);
      }
      if (e.key === `${key}:dismissed`) setDismissed(readDismissed(key));
    };
    window.addEventListener("storage", onStorage);
    return () => {
      clearTimeout(id);
      window.removeEventListener("storage", onStorage);
    };
  }, [key]);

  // The alerts, now and every half minute while the page is in view.
  useEffect(() => {
    if (!enabled) return;
    let alive = true;
    async function poll() {
      if (document.visibilityState !== "visible") return;
      try {
        const res = await fetch("/api/watch", { cache: "no-store" });
        if (!res.ok || !alive) return;
        const list = ((await res.json()) as { alerts?: StoredAlert[] }).alerts ?? [];
        latest.current = list;
        setAlerts(list);
        setNow(Math.floor(Date.now() / 1000));
        // Nothing remembered yet (the first look from this browser): everything so far counts as seen.
        if (seen.current === null && key !== null && readStored(key) === null) remember(newestAlertId(list));
      } catch {
        /* the next look tries again */
      }
    }
    void poll();
    const timer = setInterval(() => void poll(), POLL_MS);
    const onVisible = () => void poll();
    document.addEventListener("visibilitychange", onVisible);
    return () => {
      alive = false;
      clearInterval(timer);
      document.removeEventListener("visibilitychange", onVisible);
    };
  }, [enabled, key, remember]);

  // Being on the Alerts screen is looking at them, including the ones that arrive while it is open.
  useEffect(() => {
    if (pathname !== "/alerts") return;
    const id = setTimeout(() => {
      markSeen();
      markDemoSeen();
    }, 0);
    return () => clearTimeout(id);
  }, [pathname, alerts, demoCount, markSeen]);

  // The demo account's alerts (see demoFeedStore) sit among the real ones, newest first, and have their own place for what was looked at.
  const demoShown = demo.alerts.filter((a) => !demo.dismissed.includes(a.id));
  const byNewest = (a: StoredAlert, b: StoredAlert) => b.at - a.at;
  const unseen = [...unseenAlerts(alerts, seenUpTo).filter((a) => !dismissed.includes(a.id)), ...demoShown.filter((a) => a.at > demo.seenAt && !demo.read.includes(a.id))].sort(byNewest);
  const markAll = () => {
    markSeen();
    markDemoSeen();
  };
  const dismissAny = (id: number) => (id < 0 ? dismissDemoAlert(id) : dismiss(id));
  // One alert looked at: it leaves the new ones (and the bell's count) but stays on the Alerts screen. A server alert is put away from the bell the same way a dismissed one is, which the screen does not hide.
  const readAny = (id: number) => (id < 0 ? readDemoAlert(id) : dismiss(id));
  return { alerts: [...alerts, ...demoShown].sort(byNewest), unseen, now, markSeen: markAll, dismiss: dismissAny, read: readAny };
}
