"use client";

import { usePathname } from "next/navigation";
import { useCallback, useEffect, useRef, useState } from "react";
import { newestAlertId, unseenAlerts } from "@/lib/watch/unseen.ts";
import type { StoredAlert } from "@/lib/watch/types.ts";

/** Where this browser remembers the newest alert that has been looked at. (The pop-ups keep their own place, in ToastHost.) */
const READ_KEY = "replay-cotrader-alerts-read";
const POLL_MS = 30_000;

const readStored = (): number | null => {
  try {
    const v = localStorage.getItem(READ_KEY);
    return v === null || !Number.isFinite(Number(v)) ? null : Number(v);
  } catch {
    return null;
  }
};

/**
 * The latest alerts and how many of them the person has not looked at. Looking means opening the Alerts screen, or closing the small list in the header. It asks the
 * server every half minute while the page is in view; nothing is read before `enabled`. What has been looked at is kept in this browser.
 */
export function useUnseenAlerts(enabled: boolean): { alerts: StoredAlert[]; unseen: StoredAlert[]; now: number; markSeen: () => void } {
  const pathname = usePathname();
  const [alerts, setAlerts] = useState<StoredAlert[]>([]);
  const [now, setNow] = useState(() => Math.floor(Date.now() / 1000));
  const [seenUpTo, setSeenUpTo] = useState<number | null>(null);
  const latest = useRef<StoredAlert[]>([]);
  const seen = useRef<number | null>(null);

  const remember = useCallback((id: number) => {
    seen.current = id;
    setSeenUpTo(id);
    try {
      localStorage.setItem(READ_KEY, String(id));
    } catch {
      /* not remembered: the next page load starts again from the newest */
    }
  }, []);

  const markSeen = useCallback(() => remember(newestAlertId(latest.current)), [remember]);

  // What was remembered, and a change made in another tab.
  useEffect(() => {
    const id = setTimeout(() => {
      seen.current = readStored();
      setSeenUpTo(seen.current);
    }, 0);
    const onStorage = (e: StorageEvent) => {
      if (e.key === READ_KEY) {
        seen.current = readStored();
        setSeenUpTo(seen.current);
      }
    };
    window.addEventListener("storage", onStorage);
    return () => {
      clearTimeout(id);
      window.removeEventListener("storage", onStorage);
    };
  }, []);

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
        if (seen.current === null && readStored() === null) remember(newestAlertId(list));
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
  }, [enabled, remember]);

  // Being on the Alerts screen is looking at them, including the ones that arrive while it is open.
  useEffect(() => {
    if (pathname !== "/alerts") return;
    const id = setTimeout(markSeen, 0);
    return () => clearTimeout(id);
  }, [pathname, alerts, markSeen]);

  return { alerts, unseen: unseenAlerts(alerts, seenUpTo), now, markSeen };
}
