"use client";

import { OmenIcon } from "@/components/home/OmenIcon";
import { ArrowRight, BellRing, ChevronRight, GripVertical, PictureInPicture2 } from "lucide-react";
import Link from "next/link";
import { useTranslations } from "next-intl";
import { useEffect, useRef, useState, useSyncExternalStore, type CSSProperties, type PointerEvent as ReactPointerEvent } from "react";
import { createPortal, flushSync } from "react-dom";
import { alertAsk } from "@/components/AgentChat";
import { type Activity, activityOf } from "@/components/home/askPrompts";
import { MORE, OmenFeeds, type Tab } from "@/components/home/OmenFeeds";
import { DockHint } from "@/components/kit/DockTab";
import { Section } from "@/components/kit/kit";
import { useDemoBriefs } from "@/components/paper/useDemoBriefs";
import { useMoney } from "@/components/SettingsProvider";
import { TokenLogo } from "@/components/TokenLogo";
import { useWatchData } from "@/components/useWatchData";
import type { ChainId } from "@/lib/chain/chains.ts";
import type { Unit } from "@/lib/cotrader/rules.ts";
import { shortMint } from "@/lib/format.ts";
import { DOCK_DROP, DOCK_MOTION, dockSlot, rightDock, swallowClick, useInDock, useRightDock } from "@/lib/rightDock.ts";
import type { TokenBrief } from "@/lib/tokens/batch.ts";
import { tokenHref } from "@/lib/tokens/href.ts";
import { nearRules } from "@/lib/watch/overview.ts";
import { cn } from "@/lib/utils";

/** What an omen's question is carried as while it is dragged onto the circle. */
export const OMEN_DRAG = "application/x-stryke-omen";

export interface Omen {
  key: string;
  kind: "alert" | "stop" | "trim" | "up" | "down";
  /** The token it is about, when it is about one. */
  token?: { mint: string; chain: ChainId; brief?: TokenBrief };
  /** The token's ticker, or what an alert says. */
  title: string;
  /** One short line about it. */
  detail: string;
  /** The day's change or gain, and what the holding is worth. */
  pct?: number;
  worth?: { value: number; unit: Unit };
  /** How far toward a rule, 0 to 1. */
  progress?: number;
  /** What asking about it says. */
  ask: string;
  /** A few characters of it for the circle's band. */
  mark: string;
}

const pct = (n: number) => `${n > 0 ? "+" : n < 0 ? "−" : ""}${Math.abs(n).toFixed(1)}%`;

/** What is stirring in the person's wallets: unread alerts first, then the rules closest to being met, then the biggest movers. Each is a question ready to ask. */
export function useOmens(enabled: boolean): { omens: Omen[]; wallets: number | null; activity: Activity | null; status: { alerts: number; checked: number | null; now: number } } {
  const t = useTranslations("summon");
  const { data, now } = useWatchData(enabled);
  const watches = data?.watches ?? [];
  const all = watches.flatMap((w) => w.view.map((p) => ({ ...p, unit: w.unit, chain: (p as { chain?: ChainId }).chain ?? w.chain })));
  const at = (mint: string) => all.find((p) => p.mint === mint);
  const alerts = (data?.alerts ?? []).filter((a) => !a.read).slice(0, 2);
  const near = nearRules(watches).filter((r) => r.mint && r.progress >= 0.5).slice(0, 3);
  const held = all.filter((p) => p.value !== null && p.gainPct !== null && p.value > 0).sort((a, b) => b.gainPct! - a.gainPct!);
  const movers = [...new Set([held[0], held.at(-1)])].filter((p) => p !== undefined);
  const chainOf = (mint: string): ChainId => at(mint)?.chain ?? (mint.startsWith("0x") ? "ethereum" : "solana");
  const mints = [...alerts.flatMap((a) => (a.mint ? [a.mint] : [])), ...near.map((r) => r.mint!), ...movers.map((p) => p.mint)];
  const briefs = useDemoBriefs(mints.map((mint) => ({ mint, chain: chainOf(mint) })), 0);
  const token = (mint: string) => ({ mint, chain: chainOf(mint), brief: briefs[mint] });
  const name = (mint: string) => briefs[mint]?.symbol || t("unnamed");
  // An alert is written with the token's address where its name was not known: the name goes there instead.
  const named = (text: string, mint?: string) => (mint ? text.replaceAll(mint, name(mint)).replaceAll(shortMint(mint), name(mint)) : text);
  const holding = (mint: string) => {
    const p = at(mint);
    return p && p.value !== null ? { value: p.value, unit: p.unit } : undefined;
  };

  const list: Omen[] = [
    ...alerts.map((a): Omen => ({ key: `alert:${a.id}`, kind: "alert", token: a.mint ? token(a.mint) : undefined, title: named(a.title, a.mint), detail: named(a.body, a.mint), ask: alertAsk(named(a.title, a.mint), named(a.body, a.mint)), mark: named(a.title, a.mint) })),
    ...near.map((r): Omen => {
      const who = name(r.mint!);
      const stop = r.kind === "stop";
      return { key: r.key, kind: stop ? "stop" : "trim", token: token(r.mint!), title: who, detail: t(stop ? "toStop" : "toTrim", { share: Math.round(Math.min(1, r.progress) * 100) }), pct: r.at, worth: holding(r.mint!), progress: Math.min(1, r.progress), ask: t(stop ? "askStop" : "askTrim", { token: who }), mark: `${who} ${pct(r.at)}` };
    }),
    ...movers.map((p): Omen => {
      const who = name(p.mint);
      const up = p.gainPct! >= 0;
      return { key: `move:${p.mint}`, kind: up ? "up" : "down", token: token(p.mint), title: who, detail: t(up ? "best" : "worst"), pct: p.gainPct!, worth: holding(p.mint), ask: t("askMove", { token: who }), mark: `${who} ${pct(p.gainPct!)}` };
    }),
  ];
  // One line per token: the most pressing thing about it comes first.
  const omens = list.filter((o, i) => !o.token || list.findIndex((x) => x.token?.mint === o.token!.mint) === i).slice(0, 5);
  const checked = watches.reduce<number | null>((latest, w) => (w.checkedAt !== null && (latest === null || w.checkedAt > latest) ? w.checkedAt : latest), null);
  return { omens, wallets: data ? watches.length : null, activity: activityOf(data), status: { alerts: (data?.alerts ?? []).filter((a) => !a.read).length, checked, now } };
}

const PLACE_KEY = "stryke:omens-place";
/** Its name in the right sidebar's stack. */
const ID = "omens";
/** How far inside the window the widget is kept. */
const EDGE = 8;
const WIDE = "(min-width: 1024px)";
const onWide = (changed: () => void) => {
  const q = window.matchMedia(WIDE);
  q.addEventListener("change", changed);
  return () => q.removeEventListener("change", changed);
};

interface Place {
  x: number;
  y: number;
}

/**
 * Where the widget is on a wide screen: floating (a step from its own corner, kept inside the window) or in the right sidebar. Dragged by its header: let go at the
 * window's right side it joins the sidebar, and dragged out of the sidebar it floats again. Remembered.
 */
function useWidgetPlace() {
  const box = useRef<HTMLDivElement>(null);
  const [place, setPlace] = useState<Place>(() => {
    try {
      const saved = JSON.parse(localStorage.getItem(PLACE_KEY) ?? "") as Place;
      if (Number.isFinite(saved.x) && Number.isFinite(saved.y)) return { x: saved.x, y: saved.y };
    } catch {
      /* never moved, or storage blocked */
    }
    return { x: 0, y: 0 };
  });
  const at = useRef(place);
  /** The pointer is where letting go would dock it. */
  const [docking, setDocking] = useState(false);
  const wide = useSyncExternalStore(onWide, () => window.matchMedia(WIDE).matches, () => false);
  const dock = useRightDock();
  useInDock(wide ? [ID] : []);
  const slot = wide ? dockSlot(dock, ID) : null;

  /** `to`, held back where it would put any of a floating widget off the window. */
  function clamped(to: Place): Place {
    const el = box.current;
    if (!el || el.dataset.docked || getComputedStyle(el).position !== "fixed") return to;
    const r = el.getBoundingClientRect();
    const left = r.left - at.current.x;
    const top = r.top - at.current.y;
    const hold = (v: number, from: number, size: number, room: number) => Math.min(Math.max(v, EDGE - from), Math.max(EDGE - from, room - EDGE - size - from));
    return { x: hold(to.x, left, r.width, window.innerWidth), y: hold(to.y, top, r.height, window.innerHeight) };
  }
  function move(to: Place) {
    at.current = clamped(to);
    setPlace(at.current);
  }

  // A smaller window than last time must not leave it out of reach.
  useEffect(() => {
    const fit = () => move(at.current);
    fit();
    window.addEventListener("resize", fit);
    return () => window.removeEventListener("resize", fit);
    // eslint-disable-next-line react-hooks/exhaustive-deps -- `move` reads only refs
  }, []);

  function onPointerDown(e: ReactPointerEvent) {
    const target = e.target as HTMLElement;
    if (e.button !== 0 || !target.closest("[data-handle], section > div:first-child") || target.closest("button, a") || getComputedStyle(box.current!).position !== "fixed") return;
    e.preventDefault();
    const start = { x: e.clientX, y: e.clientY };
    let from = { x: e.clientX - at.current.x, y: e.clientY - at.current.y };
    let docked = slot !== null;
    let moved = false;
    const drag = (ev: PointerEvent) => {
      if (!moved && Math.hypot(ev.clientX - start.x, ev.clientY - start.y) < 4) return;
      moved = true;
      if (docked) {
        if (ev.clientX > window.innerWidth - dock.width) return rightDock.reorder(ID, ev.clientY);
        // Out of the sidebar: it floats again with its header under the pointer (its own corner is 24px in from the top right, and it is 320px wide).
        docked = false;
        from = { x: window.innerWidth - 184, y: 46 };
        at.current = { x: ev.clientX - from.x, y: ev.clientY - from.y };
        flushSync(() => {
          rightDock.remove(ID);
          setPlace(at.current);
        });
      }
      move({ x: ev.clientX - from.x, y: ev.clientY - from.y });
      const near = ev.clientX > window.innerWidth - DOCK_DROP;
      setDocking(near);
      // A folded panel opens to take it.
      if (near) rightDock.setFolded(false);
    };
    const drop = (ev: PointerEvent) => {
      window.removeEventListener("pointermove", drag);
      window.removeEventListener("pointerup", drop);
      window.removeEventListener("pointercancel", drop);
      setDocking(false);
      if (moved) swallowClick();
      if (!moved || docked) return;
      if (ev.type === "pointerup" && ev.clientX > window.innerWidth - DOCK_DROP && rightDock.add(ID)) move({ x: 0, y: 0 });
      try {
        localStorage.setItem(PLACE_KEY, JSON.stringify(at.current));
      } catch {
        /* storage blocked: it stays put for this visit */
      }
    };
    window.addEventListener("pointermove", drag);
    window.addEventListener("pointerup", drop);
    window.addEventListener("pointercancel", drop);
  }

  return { box, wide, onPointerDown, docking, slot, front: dock.widgetFront, folded: dock.folded, style: slot ? ({ width: dock.width, top: slot.top, height: slot.height } as CSSProperties) : ({ "--x": `${place.x}px`, "--y": `${place.y}px` } as CSSProperties) };
}

export function Omens({ omens, wallets, onAsk, className }: { omens: Omen[]; wallets: number | null; onAsk: (text: string) => void; className?: string }) {
  const t = useTranslations("summon");
  const money = useMoney();
  const tc = useTranslations("chat");
  const { box, wide, onPointerDown, docking, slot, front, folded, style } = useWidgetPlace();
  const docked = slot !== null;
  const yours = (
    <>
      {omens.length > 0 ? (
        <ul className="divide-y divide-border/60">
          {omens.map((o, i) => (
            <li
              key={o.key}
              draggable
              onDragStart={(e) => {
                e.dataTransfer.setData(OMEN_DRAG, o.ask);
                e.dataTransfer.effectAllowed = "copy";
              }}
              style={{ animationDelay: `${i * 90}ms` }}
              className="animate-in fade-in-0 slide-in-from-right-3 fill-mode-backwards relative cursor-grab duration-500 active:cursor-grabbing motion-reduce:animate-none"
            >
              <button type="button" onClick={() => onAsk(o.ask)} aria-label={`${o.title}. ${o.detail}`} className="peer absolute inset-0 w-full transition-colors hover:bg-primary/10" />
              <div className="pointer-events-none relative flex items-center gap-3 px-4 py-3">
                {o.token ? (
                  <Link href={tokenHref(o.token.mint, o.token.chain)} draggable={false} aria-label={t("open", { token: o.token.brief?.symbol || t("unnamed") })} className="pointer-events-auto shrink-0 transition-[scale] hover:scale-110">
                    <TokenLogo from={[o.token.brief]} mint={o.token.mint} size={36} />
                  </Link>
                ) : (
                  <span className="grid size-9 shrink-0 place-items-center border border-border">
                    <BellRing className="size-4 text-destructive" aria-hidden />
                  </span>
                )}
                <div className="flex min-w-0 flex-1 flex-col gap-0.5">
                  {o.token && o.kind !== "alert" ? (
                    <Link href={tokenHref(o.token.mint, o.token.chain)} draggable={false} className="pointer-events-auto w-fit max-w-full truncate font-heading text-sm font-bold hover:text-primary hover:underline">{o.title}</Link>
                  ) : (
                    <span className={cn("font-heading text-sm font-bold", o.kind === "alert" ? "text-pretty" : "truncate")}>{o.title}</span>
                  )}
                  <span className={cn("text-xs text-muted-foreground", o.kind === "alert" ? "line-clamp-2" : "truncate", o.kind === "stop" && "text-destructive")}>{o.detail}</span>
                </div>
                {o.pct !== undefined && (
                  <div className="flex shrink-0 flex-col items-end gap-0.5 tabular-nums">
                    <span className={cn("text-sm font-bold", o.pct < 0 ? "text-destructive" : "text-primary")}>{pct(o.pct)}</span>
                    {o.worth && <span className="text-xs text-muted-foreground">{money(o.worth.value, o.worth.unit)}</span>}
                  </div>
                )}
              </div>
              {o.progress !== undefined && (
                <span aria-hidden className="pointer-events-none absolute inset-x-0 bottom-0 h-0.5">
                  <span className={cn("block h-full", o.kind === "stop" ? "bg-destructive" : "bg-primary")} style={{ width: `${o.progress * 100}%` }} />
                </span>
              )}
            </li>
          ))}
        </ul>
      ) : (
        <p className="px-4 py-4 text-sm leading-relaxed text-muted-foreground text-pretty">
          {wallets === 0 ? (
            <Link href="/wallets?add=1" className="font-bold text-primary underline-offset-4 hover:underline">
              {t("addWallet")}
            </Link>
          ) : (
            t("quiet")
          )}
        </p>
      )}
    </>
  );
  // Until the person has a wallet of their own, the first thing shown is the market, not an empty list.
  const [chosen, setTab] = useState<Tab | null>(null);
  const tab: Tab = chosen ?? (wallets === 0 ? "movers" : "yours");
  const body = <OmenFeeds yours={yours} onAsk={onAsk} tab={tab} onTab={setTab} />;
  // "All movers" and "All research" come in from the right of the Dashboard row and push its arrow along; the last one is kept while it slides out.
  const more = MORE[tab];
  const [kept, setKept] = useState(more);
  if (more && more !== kept) setKept(more);
  const shown = more ?? kept;
  const foot = (
    <div className="flex h-11 shrink-0 items-stretch border-t border-border text-sm font-bold text-muted-foreground">
      <Link href="/dashboard" className="flex min-w-0 flex-1 items-center justify-between gap-2 px-4 transition-colors hover:bg-primary/10 hover:text-foreground">
        {t("dashboard")} <ArrowRight className="size-4 shrink-0" aria-hidden />
      </Link>
      <div className={cn("overflow-hidden transition-[max-width] duration-300 ease-out motion-reduce:transition-none", more ? "max-w-48" : "max-w-0")}>
        {shown && (
          <Link href={shown.href} tabIndex={more ? undefined : -1} className={cn("flex h-full items-center gap-1 border-l border-border px-4 text-xs whitespace-nowrap transition-[colors,transform,opacity] duration-300 hover:bg-primary/10 hover:text-primary motion-reduce:transition-none", more ? "translate-x-0 opacity-100" : "translate-x-full opacity-0")}>
            {t(shown.label)}
            <ChevronRight className="size-3.5" aria-hidden />
          </Link>
        )}
      </div>
    </div>
  );
  const iconButton = "grid size-8 shrink-0 place-items-center text-muted-foreground transition-colors hover:text-foreground";
  // On a wide screen a widget floating over the page or a sidebar on its right, moved by its header; on a narrow one a box under the circle.
  const widget = (
    <div
      ref={box}
      data-docked={docked || undefined}
      data-dock-id={docked ? ID : undefined}
      onClickCapture={slot && !slot.open ? () => rightDock.expand(ID) : undefined}
      onPointerDownCapture={() => rightDock.setWidgetFront(true)}
      onPointerDown={onPointerDown}
      style={docked && folded ? { ...style, translate: "100%" } : style}
      className={cn(
        "lg:fixed",
        docked ? cn("right-0 flex flex-col overflow-clip lg:z-[58]", DOCK_MOTION) : "lg:top-6 lg:right-[calc(var(--chat-dock,0px)+1.5rem)] lg:w-80 lg:[translate:var(--x)_var(--y)]",
        slot?.ruled && "border-t border-border",
        // Among the floating chat windows (60 and up), over them when it was touched last.
        !docked && (front ? "lg:z-[75]" : "lg:z-[59]"),
        className,
        docked && "m-0 w-auto max-w-none",
      )}
    >
      {docking && <DockHint />}
      {docked ? (
        <section aria-label={t("omens")} inert={folded || undefined} className="flex min-h-0 flex-1 flex-col">
          <div data-handle className="flex h-[64px] shrink-0 cursor-move touch-none items-center gap-2 border-b border-border px-4 select-none">
            <span className="grid size-10 shrink-0 place-items-center border border-border">
              <OmenIcon className="size-5 text-primary" />
            </span>
            <div className="min-w-0 flex-1">
              <h2 className="truncate text-sm font-bold">{t("omens")}</h2>
            </div>
            <button type="button" onClick={() => rightDock.remove(ID)} aria-label={tc("undock")} title={tc("undock")} className={cn(iconButton, "text-primary")}>
              <PictureInPicture2 className="size-4" aria-hidden />
            </button>
          </div>
          <div className="min-h-0 flex-1 overflow-y-auto overscroll-contain [scrollbar-width:none]">{body}</div>
          {foot}
        </section>
      ) : (
        <Section title={t("omens")} info={t("omensInfo")} icon={OmenIcon} action={<GripVertical className="hidden size-4 text-muted-foreground lg:block" aria-hidden />} className="border-foreground/10 bg-secondary/45 backdrop-blur-xl backdrop-saturate-150 lg:shadow-hard" headerClassName="lg:cursor-move lg:touch-none lg:select-none">
          <div className="max-h-[min(28rem,60dvh)] overflow-y-auto overscroll-contain [scrollbar-width:none]">{body}</div>
          {foot}
        </Section>
      )}
    </div>
  );
  // Over the page it is drawn on the page itself: inside the animated page it would be neither fixed to the window nor able to blur what is behind it.
  return wide ? createPortal(widget, document.getElementById("app-layer") ?? document.body) : widget;
}
