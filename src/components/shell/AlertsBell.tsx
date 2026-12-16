"use client";

import { Bell } from "lucide-react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useTranslations } from "next-intl";
import { useEffect, useRef, useState, type ReactNode } from "react";
import { AlertList } from "@/components/AlertsPanel";
import { Popover, PopoverContent, PopoverTrigger } from "@/components/ui/popover";
import type { StoredAlert } from "@/lib/watch/types.ts";

/** How many new alerts the small list shows. The rest are on the Alerts screen. */
const SHOWN = 5;

/** The count as it fits in a badge. */
export const badgeText = (n: number) => (n > 9 ? "9+" : String(n));

/**
 * The body of the alerts dropdown: the header, the list of new alerts and the way to the whole Alerts screen. Closing the dropdown does not mark alerts as read;
 * only the "Mark all as read" button or opening the Alerts page counts as having looked.
 */
export function AlertsDropdownBody({ alerts, now, onSeen, onClose, onDismiss, onRead }: { alerts: StoredAlert[]; now: number; onSeen: () => void; onClose: () => void; /** Puts one alert away with its X. */ onDismiss?: (id: number) => void; /** Counts one alert as looked at (its coin or market was opened, or it was). */ onRead?: (id: number) => void }) {
  const router = useRouter();
  const t = useTranslations("shell");
  const nav = useTranslations("nav");
  const unseen = alerts.length;
  // Clicking an alert opens the Alerts screen at that alert.
  const open = (a: StoredAlert) => {
    onRead?.(a.id);
    onClose();
    router.push(`/alerts?highlight=${a.id}`);
  };
  const seenAndClose = () => {
    onSeen();
    onClose();
  };
  return (
    <>
      <div className="flex items-center justify-between gap-3 border-b border-border px-4 py-3">
        <h2 className="text-sm font-bold">{nav("alerts")}</h2>
        <div className="flex items-center gap-3">
          {alerts.length > 0 && (
            <button type="button" onClick={seenAndClose} className="corners-diag text-xs font-bold text-primary hover:underline">
              {t("markRead")}
            </button>
          )}
          <span className="text-xs text-muted-foreground">{unseen > 0 ? t("newCount", { count: unseen }) : t("nothingNew")}</span>
        </div>
      </div>
      <div className="max-h-[min(24rem,60dvh)] overflow-y-auto overscroll-contain [scrollbar-width:none] [&::-webkit-scrollbar]:hidden">
        {alerts.length > 0 ? <AlertList alerts={alerts.slice(0, SHOWN)} now={now} flat empty="" onNavigate={onClose} onDismiss={onDismiss} onOpen={open} onRead={onRead} /> : <p className="px-4 py-6 text-sm text-muted-foreground">{t("caughtUp")}</p>}
      </div>
      <div className="border-t border-border p-3">
        {/* Opening the Alerts page counts as having looked, the same as "Mark all as read". */}
        <Link href="/alerts" onClick={seenAndClose} className="cut-btn cut-btn-solid inline-flex h-11 w-full items-center justify-center px-6 text-sm font-bold">
          {t("openAlerts")}
        </Link>
      </div>
    </>
  );
}

/**
 * The bell in the phone's top bar: a badge with how many alerts have not been looked at, and a small list of those new ones that opens under it on click.
 * The same list opens on hover from the Alerts link in the desktop sidebar (see AppShell). Closing the list does not mark alerts as read.
 */
export function AlertsBell({ alerts, now, onSeen, onDismiss, onRead }: { /** The alerts that have not been looked at yet, newest first. */ alerts: StoredAlert[]; now: number; onSeen: () => void; onDismiss?: (id: number) => void; onRead?: (id: number) => void }) {
  const t = useTranslations("shell");
  const nav = useTranslations("nav");
  const unseen = alerts.length;
  const [open, setOpen] = useState(false);
  const close = () => setOpen(false);
  return (
    <Popover open={open} onOpenChange={(o) => (o ? setOpen(true) : close())}>
      <PopoverTrigger asChild>
        <button type="button" aria-label={unseen > 0 ? t("alertsNew", { count: unseen }) : nav("alerts")} className="corners-diag corners-diag-sm relative grid size-10 place-items-center text-muted-foreground transition-colors hover:text-foreground focus-visible:outline-none aria-expanded:text-foreground">
          <Bell className="size-5" aria-hidden />
          {unseen > 0 && <span aria-hidden className="absolute right-1 top-1 grid h-4 min-w-4 place-items-center border border-primary bg-primary px-1 text-[10px] font-bold leading-none tabular-nums text-primary-foreground">{badgeText(unseen)}</span>}
        </button>
      </PopoverTrigger>
      <PopoverContent align="end" sideOffset={8} collisionPadding={12} className="w-[min(24rem,calc(100vw-1.5rem))] gap-0 rounded-none border border-border bg-card p-0 shadow-none ring-0">
        <AlertsDropdownBody alerts={alerts} now={now} onSeen={onSeen} onClose={close} onDismiss={onDismiss} onRead={onRead} />
      </PopoverContent>
    </Popover>
  );
}

/**
 * An alerts dropdown that opens when its trigger is hovered (and stays open while the pointer is over the trigger or the list). Used by the Alerts link in the
 * desktop sidebar. Closing it (pointer leaves, or it loses focus) does not mark alerts as read; only "Mark all as read" or opening the Alerts page does.
 */
export function HoverAlertsPopover({ alerts, now, onSeen, onDismiss, onRead, trigger, fullWidth = true }: { alerts: StoredAlert[]; now: number; onSeen: () => void; onDismiss?: (id: number) => void; onRead?: (id: number) => void; trigger: (open: boolean) => ReactNode; /** Stretch the trigger to its container's width (full sidebar) or size to the icon (micro sidebar). */ fullWidth?: boolean }) {
  const [open, setOpen] = useState(false);
  const leaveTimer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const cancelLeave = () => {
    if (leaveTimer.current) {
      clearTimeout(leaveTimer.current);
      leaveTimer.current = null;
    }
  };
  const close = () => {
    cancelLeave();
    setOpen(false);
  };
  const scheduleClose = () => {
    cancelLeave();
    leaveTimer.current = setTimeout(close, 120);
  };
  const onEnter = () => {
    cancelLeave();
    setOpen(true);
  };
  useEffect(() => () => cancelLeave(), []);
  // The trigger wrapper is a real block (not display:contents) so the popover has a box to anchor to, and it fills the nav item's width so the dropdown lines up with the link.
  return (
    <Popover open={open} onOpenChange={(o) => (o ? setOpen(true) : close())}>
      <PopoverTrigger asChild>
        <div
          onMouseEnter={onEnter}
          onMouseLeave={scheduleClose}
          onFocus={onEnter}
          onBlur={scheduleClose}
          className={fullWidth ? "w-full" : "inline-block"}
        >
          {trigger(open)}
        </div>
      </PopoverTrigger>
      <PopoverContent
        side="right"
        align="start"
        sideOffset={8}
        collisionPadding={12}
        onMouseEnter={cancelLeave}
        onMouseLeave={scheduleClose}
        className="w-[min(24rem,calc(100vw-1.5rem))] gap-0 rounded-none border border-border bg-card p-0 shadow-none ring-0"
      >
        {/* Arrow points left at the Alerts link, matching the micro-sidebar tooltip's arrow. Only its two slanted
            edges are stroked; the base (against the dropdown) is left open so it merges with the box. The Alerts
            link is 40px tall, so the arrow sits 15px down — its apex (mid-10px arrow) lands on the bell's centre. */}
        <svg aria-hidden width="10" height="10" viewBox="0 0 10 10" className="absolute left-[-9px] top-[15px]">
          <polygon points="0,5 10,0 10,10" fill="var(--card)" />
          <line x1="0" y1="5" x2="10" y2="0" stroke="var(--border)" strokeWidth="1" />
          <line x1="0" y1="5" x2="10" y2="10" stroke="var(--border)" strokeWidth="1" />
        </svg>
        <AlertsDropdownBody alerts={alerts} now={now} onSeen={onSeen} onClose={close} onDismiss={onDismiss} onRead={onRead} />
      </PopoverContent>
    </Popover>
  );
}
