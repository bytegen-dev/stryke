"use client";

import { Bell } from "lucide-react";
import Link from "next/link";
import { useState } from "react";
import { AlertList } from "@/components/AlertsPanel";
import { Popover, PopoverContent, PopoverTrigger } from "@/components/ui/popover";
import type { StoredAlert } from "@/lib/watch/types.ts";

/** How many new alerts the small list shows. The rest are on the Alerts screen. */
const SHOWN = 5;

/** The count as it fits in a badge. */
export const badgeText = (n: number) => (n > 9 ? "9+" : String(n));

/**
 * The bell in the phone's top bar: a badge with how many alerts have not been looked at, and a small list of those new ones that opens under it (the ones already seen
 * are on the Alerts screen, not here), with a button to the whole screen. Closing the list, however it is closed, counts as having looked.
 */
export function AlertsBell({ alerts, now, onSeen }: { /** The alerts that have not been looked at yet, newest first. */ alerts: StoredAlert[]; now: number; onSeen: () => void }) {
  const unseen = alerts.length;
  const [open, setOpen] = useState(false);
  const close = () => {
    setOpen(false);
    onSeen();
  };
  return (
    <Popover open={open} onOpenChange={(o) => (o ? setOpen(true) : close())}>
      <PopoverTrigger asChild>
        <button type="button" aria-label={unseen > 0 ? `Alerts, ${unseen} new` : "Alerts"} className="relative grid size-10 place-items-center text-muted-foreground transition-colors hover:text-foreground aria-expanded:text-foreground">
          <Bell className="size-5" aria-hidden />
          {unseen > 0 && <span aria-hidden className="absolute right-1 top-1 grid h-4 min-w-4 place-items-center border border-primary bg-primary px-1 text-[10px] font-bold leading-none tabular-nums text-primary-foreground">{badgeText(unseen)}</span>}
        </button>
      </PopoverTrigger>
      <PopoverContent align="end" sideOffset={8} collisionPadding={12} className="w-[min(24rem,calc(100vw-1.5rem))] gap-0 rounded-none border border-border bg-card p-0 shadow-none ring-0">
        <div className="flex items-center justify-between gap-3 border-b border-border px-4 py-3">
          <h2 className="text-sm font-bold">Alerts</h2>
          <span className="text-xs text-muted-foreground">{unseen > 0 ? `${unseen} new` : "Nothing new"}</span>
        </div>
        <div className="max-h-[min(24rem,60dvh)] overflow-y-auto overscroll-contain [scrollbar-width:none] [&::-webkit-scrollbar]:hidden">
          {alerts.length > 0 ? <AlertList alerts={alerts.slice(0, SHOWN)} now={now} flat empty="" /> : <p className="px-4 py-6 text-sm text-muted-foreground">You&apos;re all caught up. New alerts show here as they arrive.</p>}
        </div>
        <div className="border-t border-border p-3">
          <Link href="/alerts" onClick={close} className="cut-btn cut-btn-solid inline-flex h-11 w-full items-center justify-center px-6 text-sm font-bold">
            Open alerts
          </Link>
        </div>
      </PopoverContent>
    </Popover>
  );
}
