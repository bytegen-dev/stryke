"use client";

import { Bell, X } from "lucide-react";
import { useRouter } from "next/navigation";
import { useTranslations } from "next-intl";
import { useCallback, useEffect, useRef, useState } from "react";
import { createPortal } from "react-dom";
import { useSettings } from "@/components/SettingsProvider";
import { ALERT_KINDS } from "@/lib/alertKinds.ts";
import { shortMint } from "@/lib/format.ts";
import { NEW_POSITION_EVENT } from "@/components/AgentChat";
import { newAlertsToShow } from "@/lib/alertToasts.ts";
import { playChime, unlockAudio } from "@/lib/sound.ts";
import { onToast, pushToast, type ToastItem } from "@/lib/toasts.ts";
import type { StoredAlert } from "@/lib/watch/types.ts";
import { cn } from "@/lib/utils";

/** How long a message stays, how long it takes to leave, how many show at once, and how often the server is asked for new alerts. */
const STAY_MS = 7000;
const LEAVE_MS = 420;
const MAX_VISIBLE = 4;
const POLL_MS = 15_000;
const SEEN_KEY = "replay:seen-alert";

const ACCENT: Record<ToastItem["tone"], string> = {
  good: "border-l-primary text-primary",
  bad: "border-l-destructive text-destructive",
  warn: "border-l-amber-500 text-amber-500",
  muted: "border-l-muted-foreground text-muted-foreground",
};

interface Live {
  item: ToastItem;
  leaving: boolean;
}

/** One message: it slides in from the right edge, waits (a thin line shows how long, and pauses while it is pointed at), then slides out and lets the others close up. */
function ToastCard({ live, onLeave, onDone, onOpen }: { live: Live; onLeave: (id: string) => void; onDone: (id: string) => void; onOpen: (item: ToastItem) => void }) {
  const cm = useTranslations("common");
  const { item, leaving } = live;
  const [paused, setPaused] = useState(false);
  const remaining = useRef(STAY_MS);
  const startedAt = useRef(0);
  const Icon = item.kind === "info" ? Bell : ALERT_KINDS[item.kind].Icon;

  // The time it stays runs only while it is not being pointed at; a pause keeps what was left.
  useEffect(() => {
    if (leaving || paused) return;
    startedAt.current = Date.now();
    const id = setTimeout(() => onLeave(item.id), remaining.current);
    return () => {
      clearTimeout(id);
      remaining.current = Math.max(600, remaining.current - (Date.now() - startedAt.current));
    };
  }, [leaving, paused, item.id, onLeave]);

  useEffect(() => {
    if (!leaving) return;
    const id = setTimeout(() => onDone(item.id), LEAVE_MS);
    return () => clearTimeout(id);
  }, [leaving, item.id, onDone]);

  return (
    // Closing up: the row's height runs down to nothing (after the message has started to go), so the ones below glide up instead of jumping.
    <div className={cn("grid transition-[grid-template-rows] duration-300 ease-out", leaving ? "grid-rows-[0fr] delay-100" : "grid-rows-[1fr]")}>
      {/* The right padding reaches the screen's edge, so the message comes in from the edge itself, not from an invisible line a little way in. */}
      <div className="min-h-0 overflow-hidden pr-4 pb-3">
        <div
          className={cn("toast-in pointer-events-auto relative flex border border-l-4 border-border bg-card shadow-lg transition-[translate,opacity] duration-300 ease-in", ACCENT[item.tone].split(" ")[0], leaving && "translate-x-[calc(100%+1rem)] opacity-0")}
          onMouseEnter={() => setPaused(true)}
          onMouseLeave={() => setPaused(false)}
          onFocus={() => setPaused(true)}
          onBlur={() => setPaused(false)}
        >
          <button type="button" onClick={() => onOpen(item)} className="flex min-w-0 flex-1 gap-3 p-3 pr-10 text-left">
            <div className={cn("grid size-8 shrink-0 place-items-center border border-current/40", ACCENT[item.tone].split(" ")[1])}>
              <Icon className="size-4" strokeWidth={1.75} aria-hidden />
            </div>
            <div className="flex min-w-0 flex-col gap-0.5">
              <span className="text-sm font-bold leading-snug">{item.title}</span>
              {item.body && <span className="line-clamp-2 text-xs leading-relaxed text-muted-foreground">{item.body}</span>}
            </div>
          </button>
          <button type="button" onClick={() => onLeave(item.id)} aria-label={cm("dismiss")} className="absolute top-1.5 right-1.5 grid size-7 place-items-center text-muted-foreground transition-colors hover:text-foreground">
            <X className="size-4" aria-hidden />
          </button>
          {!leaving && <span aria-hidden className={cn("toast-progress absolute inset-x-0 bottom-0 h-0.5 bg-current opacity-50", ACCENT[item.tone].split(" ")[1])} style={{ animationDuration: `${STAY_MS}ms`, animationPlayState: paused ? "paused" : "running" }} />}
        </div>
      </div>
    </div>
  );
}

/**
 * In-app alerts: a message in the top right corner when an alert arrives while the app is open, with a sound, both of which can be turned down or off in Settings.
 * It asks the server for the alerts every few seconds (the alerts are made by the checks, whoever started them) and announces the new, recent ones; the first look only
 * notes where things stand, so opening the app never replays the past. Mounted once, inside the signed-in app.
 */
export function ToastHost() {
  const router = useRouter();
  const { settings } = useSettings();
  const latest = useRef(settings);
  useEffect(() => {
    latest.current = settings;
  });
  const [live, setLive] = useState<Live[]>([]);

  const leave = useCallback((id: string) => setLive((l) => l.map((x) => (x.item.id === id ? { ...x, leaving: true } : x))), []);
  const done = useCallback((id: string) => setLive((l) => l.filter((x) => x.item.id !== id)), []);

  // Anything can ask for a message (a batch of alerts, the sample in Settings).
  useEffect(
    () =>
      onToast((item) => {
        setLive((l) => {
          if (l.some((x) => x.item.id === item.id)) return l;
          const next = [...l, { item, leaving: false }];
          const showing = next.filter((x) => !x.leaving);
          // More than fit: the oldest leaves to make room.
          return showing.length > MAX_VISIBLE ? next.map((x) => (x === showing[0] ? { ...x, leaving: true } : x)) : next;
        });
        if (!item.silent && latest.current.sound) void playChime(item.tone, latest.current.volume);
      }),
    [],
  );

  // Browsers allow sound only after the visitor has touched the page: the first touch starts it.
  useEffect(() => {
    const unlock = () => void unlockAudio();
    window.addEventListener("pointerdown", unlock, { once: true });
    window.addEventListener("keydown", unlock, { once: true });
    return () => {
      window.removeEventListener("pointerdown", unlock);
      window.removeEventListener("keydown", unlock);
    };
  }, []);

  // New alerts from the server.
  useEffect(() => {
    let alive = true;
    const read = () => {
      try {
        const v = localStorage.getItem(SEEN_KEY);
        return v === null ? null : Number(v);
      } catch {
        return null;
      }
    };
    let seen = read();
    async function poll() {
      if (document.visibilityState !== "visible") return;
      try {
        const res = await fetch("/api/watch", { cache: "no-store" });
        if (!res.ok || !alive) return;
        const { alerts } = (await res.json()) as { alerts: StoredAlert[] };
        const batch = newAlertsToShow(alerts, seen, Math.floor(Date.now() / 1000));
        if (batch.newestId !== null && batch.newestId !== seen) {
          seen = batch.newestId;
          try {
            localStorage.setItem(SEEN_KEY, String(seen));
          } catch {
            /* not remembered: the next page load treats it as the first look */
          }
        }
        // A position that has just opened: the default CoTrader asks about it (its own message, apart from the pop-ups below).
        for (const a of batch.opened) window.dispatchEvent(new CustomEvent(NEW_POSITION_EVENT, { detail: { id: a.id, mint: a.mint, label: a.title.replace(/^Watching\s+/i, "") || shortMint(a.mint!) } }));
        // Switched off in Settings: the alerts are still marked as seen, so switching it on later does not announce old ones.
        if (!latest.current.popups || batch.toasts.length === 0) return;
        batch.toasts.forEach((t) => pushToast(t));
        if (latest.current.sound && batch.tone) void playChime(batch.tone, latest.current.volume);
      } catch {
        /* the next look tries again */
      }
    }
    void poll();
    const timer = setInterval(() => void poll(), POLL_MS);
    return () => {
      alive = false;
      clearInterval(timer);
    };
  }, []);

  if (typeof document === "undefined") return null;
  return createPortal(
    <div aria-live="polite" role="status" className="pointer-events-none fixed top-0 right-0 z-[95] flex w-[min(27rem,100vw)] flex-col pt-[max(1rem,env(safe-area-inset-top))] pl-4">
      {live.map((x) => (
        <ToastCard
          key={x.item.id}
          live={x}
          onLeave={leave}
          onDone={done}
          onOpen={(item) => {
            leave(item.id);
            item.onOpen?.();
            if (item.href) router.push(item.href);
          }}
        />
      ))}
    </div>,
    document.body,
  );
}
