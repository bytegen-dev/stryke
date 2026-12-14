"use client";

import { useDemoMode } from "@/components/demo/demoMode";
import { useDemoWatch } from "@/components/demo/useDemoWatch";
import { useCallback, useEffect, useState } from "react";
import type { PublicWatch } from "@/lib/watch/public.ts";
import { SYNCED_EVENT } from "@/lib/watch/stale.ts";
import type { StoredAlert } from "@/lib/watch/types.ts";

export interface WatchData {
  watches: PublicWatch[];
  alerts: StoredAlert[];
  max: number;
  free?: string[];
}

/** What the account watches and the alerts raised, read when `enabled` and again every minute while the page is in view. It reads only; checking the wallets is the Watch page's, the scheduler's and the webhook's job. */
export function useWatchData(enabled: boolean): { data: WatchData | null; now: number; failed: boolean; reload: () => Promise<void> } {
  // In demo mode every screen that reads the watched wallets reads the demo account instead.
  const demo = useDemoMode() === true;
  const practice = useDemoWatch(demo);
  const [data, setData] = useState<WatchData | null>(null);
  const [failed, setFailed] = useState(false);
  const [now, setNow] = useState(() => Math.floor(Date.now() / 1000));

  const reload = useCallback(async () => {
    try {
      const res = await fetch("/api/watch", { cache: "no-store" });
      if (!res.ok) throw new Error(String(res.status));
      setData((await res.json()) as WatchData);
      setNow(Math.floor(Date.now() / 1000));
      setFailed(false);
    } catch {
      setFailed(true);
    }
  }, []);

  useEffect(() => {
    if (!enabled || demo) return;
    const first = setTimeout(() => void reload(), 0);
    const timer = setInterval(() => {
      if (document.visibilityState === "visible") void reload();
    }, 60_000);
    // The sync on opening the app has finished: read what it stored.
    const synced = () => void reload();
    window.addEventListener(SYNCED_EVENT, synced);
    return () => {
      clearTimeout(first);
      clearInterval(timer);
      window.removeEventListener(SYNCED_EVENT, synced);
    };
  }, [enabled, demo, reload]);

  return demo ? practice : { data, now, failed, reload };
}
