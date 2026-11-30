"use client";

import { useEffect, useRef } from "react";
import { anyStale, SYNCED_EVENT } from "@/lib/watch/stale.ts";

/**
 * Syncs the person's wallets when the app opens, if they are out of date: on a host with no background scheduler running (or between its runs) the data on screen could be
 * hours old, and the screens only read what is stored. Once per time the app is opened, and only when a wallet is older than a minute and a half; it tells the screens when
 * it is done so they read the new figures. A failure is left alone: the screens still show what is stored, and the Sync button is there. It draws nothing. Mounted only for
 * someone signed in.
 */
export function SyncOnOpen() {
  const ran = useRef(false);
  useEffect(() => {
    if (ran.current) return;
    ran.current = true;
    void (async () => {
      try {
        const res = await fetch("/api/watch", { cache: "no-store" });
        if (!res.ok) return;
        const { watches } = (await res.json()) as { watches?: { checkedAt: number | null }[] };
        if (!watches || !anyStale(watches, Math.floor(Date.now() / 1000))) return;
        await fetch("/api/watch/check", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ utcOffsetMinutes: -new Date().getTimezoneOffset() }), signal: AbortSignal.timeout(45_000) });
        window.dispatchEvent(new Event(SYNCED_EVENT));
      } catch {
        /* slow or unreachable: what is stored is still shown */
      }
    })();
  }, []);
  return null;
}
