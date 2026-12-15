"use client";

import { useEffect, useState } from "react";
import { type Ask, activityOf, askPrompts } from "@/components/home/askPrompts";
import type { WatchData } from "@/components/useWatchData";

/**
 * The questions to offer in a chat, from what the person has. The wallets are read once, when the questions are first on show (`enabled`), and not again: the chat is on
 * every screen, so it does not poll. Nothing is offered until they have been read.
 */
export function useAsks(enabled: boolean, tc: (key: string) => string): Ask[] {
  const [data, setData] = useState<WatchData | null>(null);
  useEffect(() => {
    if (!enabled || data) return;
    let alive = true;
    fetch("/api/watch", { cache: "no-store" })
      .then((r) => (r.ok ? (r.json() as Promise<WatchData>) : null))
      .then((d) => alive && d && setData(d))
      .catch(() => {});
    return () => {
      alive = false;
    };
  }, [enabled, data]);
  return askPrompts(tc, activityOf(data));
}
