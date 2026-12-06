"use client";

import { RefreshCw } from "lucide-react";
import { useTranslations } from "next-intl";
import { useEffect, useState } from "react";
import { Tooltip, TooltipContent, TooltipProvider, TooltipTrigger } from "@/components/ui/tooltip";
import { cn } from "@/lib/utils";

/** How long the button rests after a sync, so it cannot be pressed again and again. */
export const SYNC_COOLDOWN_S = 30;
/** The icon turns for at least this long, so a sync that answers at once still visibly happens. */
const MIN_SPIN_MS = 900;

/**
 * An icon-only button that runs a sync. It turns while the sync runs, and when that is done it rests for half a minute: disabled, with a tooltip that counts down the
 * time left. `onSync` should finish when the sync and the reading of its result are done.
 */
export function SyncButton({ onSync, className }: { onSync: () => Promise<void>; className?: string }) {
  const cm = useTranslations("common");
  const t = useTranslations("position");
  const [syncing, setSyncing] = useState(false);
  const [until, setUntil] = useState<number | null>(null);
  const [left, setLeft] = useState(0);

  // While it rests: how many seconds are left, until there are none.
  useEffect(() => {
    if (until === null) return;
    const tick = () => {
      const s = Math.ceil((until - Date.now()) / 1000);
      if (s <= 0) {
        setUntil(null);
        setLeft(0);
      } else setLeft(s);
    };
    const first = setTimeout(tick, 0);
    const timer = setInterval(tick, 250);
    return () => {
      clearTimeout(first);
      clearInterval(timer);
    };
  }, [until]);

  const resting = until !== null;
  const label = syncing ? cm("syncing") : resting ? t("syncedWait", { seconds: Math.max(left, 1) }) : t("syncNow");

  async function run() {
    if (syncing || resting) return;
    setSyncing(true);
    try {
      await Promise.all([onSync(), new Promise((r) => setTimeout(r, MIN_SPIN_MS))]);
    } finally {
      setSyncing(false);
      setUntil(Date.now() + SYNC_COOLDOWN_S * 1000);
    }
  }

  return (
    <TooltipProvider delayDuration={100}>
      <Tooltip>
        <TooltipTrigger asChild>
          {/* A disabled button does not hear the pointer, so the tooltip hangs on the box around it. */}
          <span tabIndex={syncing || resting ? 0 : -1} className={cn("inline-flex", className)}>
            <button type="button" onClick={() => void run()} disabled={syncing || resting} aria-label={label} className="grid size-8 place-items-center border border-border bg-background/60 text-muted-foreground transition-colors hover:border-primary/50 hover:text-primary disabled:pointer-events-none disabled:opacity-50">
              <RefreshCw className={cn("size-4", syncing && "animate-spin")} aria-hidden />
            </button>
          </span>
        </TooltipTrigger>
        <TooltipContent side="top">{label}</TooltipContent>
      </Tooltip>
    </TooltipProvider>
  );
}
