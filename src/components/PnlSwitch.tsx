"use client";

import { ArrowLeftRight } from "lucide-react";
import { useTranslations } from "next-intl";
import { useSyncExternalStore } from "react";

const KEY = "replay-cotrader-pnl-view";
export type PnlView = "realized" | "unrealized";
const listeners = new Set<() => void>();
let current: PnlView = "realized";
let loaded = false;

const read = (): PnlView => {
  if (!loaded && typeof window !== "undefined") {
    loaded = true;
    try {
      if (localStorage.getItem(KEY) === "unrealized") current = "unrealized";
    } catch {
      /* storage blocked: it starts on realized */
    }
  }
  return current;
};

function choose(next: PnlView) {
  current = next;
  try {
    localStorage.setItem(KEY, next);
  } catch {
    /* not saved; it still applies for now */
  }
  listeners.forEach((l) => l());
}

/** Whether the P&L tiles show what has been sold (realized) or what is still open (unrealized). One choice shared by every P&L tile, kept in this browser. */
export function usePnlView(): [PnlView, (v: PnlView) => void] {
  const view = useSyncExternalStore(
    (cb) => {
      listeners.add(cb);
      return () => listeners.delete(cb);
    },
    read,
    () => "realized" as PnlView,
  );
  return [view, choose];
}

/** The tile's label: "P&L" for what is realized, "uP&L" for what is still open. */
/** The tile's name for a view, in the person's language. */
export function usePnlLabel(): (view: PnlView) => string {
  const t = useTranslations("position");
  return (view) => t(view);
}

/** A small button in the corner of a P&L tile that flips it between realized and unrealized; it names the view it switches to. */
export function PnlSwitch() {
  const t = useTranslations("position");
  const pnlLabel = usePnlLabel();
  const [view, setView] = usePnlView();
  const next = view === "realized" ? "unrealized" : "realized";
  return (
    <button
      type="button"
      onClick={() => setView(next)}
      aria-label={t("showPnl", { view: t(next) })}
      className="flex h-5 items-center gap-1 whitespace-nowrap border border-border px-1.5 text-[10px] font-bold leading-none text-muted-foreground transition-colors hover:bg-secondary hover:text-foreground"
    >
      <ArrowLeftRight className="size-3" aria-hidden />
      {pnlLabel(next)}
    </button>
  );
}
