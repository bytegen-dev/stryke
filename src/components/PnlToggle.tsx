"use client";

import { useTranslations } from "next-intl";
import { useSyncExternalStore } from "react";
import { PNL_RANGES, type PnlRange } from "@/lib/watch/pnl.ts";
import { cn } from "@/lib/utils";

const KEY = "replay-cotrader-pnl-range";
const listeners = new Set<() => void>();
let current: PnlRange = "24h";
let loaded = false;

const read = (): PnlRange => {
  if (!loaded && typeof window !== "undefined") {
    loaded = true;
    try {
      const saved = localStorage.getItem(KEY);
      if (PNL_RANGES.some((r) => r.id === saved)) current = saved as PnlRange;
    } catch {
      /* storage blocked: it starts at 24h */
    }
  }
  return current;
};

function choose(next: PnlRange) {
  current = next;
  try {
    localStorage.setItem(KEY, next);
  } catch {
    /* not saved; it still applies for now */
  }
  listeners.forEach((l) => l());
}

/** The window the P&L is read over (24h, 7d or 30d). One choice shared by every P&L tile, kept in this browser. */
export function usePnlRange(): [PnlRange, (r: PnlRange) => void] {
  const range = useSyncExternalStore(
    (cb) => {
      listeners.add(cb);
      return () => listeners.delete(cb);
    },
    read,
    () => "24h" as PnlRange,
  );
  return [range, choose];
}

/** 24h, 7d and 30d as one small segmented control in the corner of the P&L tile: one outer border, thin dividers, the chosen one filled. */
export function PnlToggle() {
  const t = useTranslations("position");
  const [range, setRange] = usePnlRange();
  return (
    <div role="group" aria-label={t("pnlOver")} className="flex items-stretch divide-x divide-border border border-border">
      {PNL_RANGES.map((r) => (
        <button
          key={r.id}
          type="button"
          aria-pressed={range === r.id}
          onClick={() => setRange(r.id)}
          className={cn("h-5 px-1.5 text-[10px] font-bold leading-none tabular-nums transition-colors", range === r.id ? "bg-primary/20 text-primary" : "text-muted-foreground hover:bg-secondary hover:text-foreground")}
        >
          {r.label}
        </button>
      ))}
    </div>
  );
}
