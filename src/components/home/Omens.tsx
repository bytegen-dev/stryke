"use client";

import { BellRing, ChevronLeft, ChevronsRight, GripVertical, PictureInPicture2, Radar } from "lucide-react";
import Link from "next/link";
import { useTranslations } from "next-intl";
import { useEffect, useRef, useState, useSyncExternalStore, type CSSProperties, type PointerEvent as ReactPointerEvent } from "react";
import { createPortal, flushSync } from "react-dom";
import { alertAsk } from "@/components/AgentChat";
import { Section } from "@/components/kit/kit";
import { useDemoBriefs } from "@/components/paper/useDemoBriefs";
import { useMoney } from "@/components/SettingsProvider";
import { TokenLogo } from "@/components/TokenLogo";
import { useWatchData } from "@/components/useWatchData";
import type { ChainId } from "@/lib/chain/chains.ts";
import type { Unit } from "@/lib/cotrader/rules.ts";
import { shortMint } from "@/lib/format.ts";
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
export function useOmens(enabled: boolean): { omens: Omen[]; wallets: number | null } {
  const t = useTranslations("summon");
  const { data } = useWatchData(enabled);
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
  return { omens, wallets: data ? watches.length : null };
}

const PLACE_KEY = "stryke:omens-place";
/** How far inside the window the widget is kept. */
const EDGE = 8;
/** How close to the window's right side the pointer lets go for the widget to become a sidebar there. */
const DOCK_AT = 48;
/** The sidebar's width, the same range as a docked chat's. */
const WIDTH = { start: 320, min: 280, max: 560 };
const clampWidth = (w: number) => Math.round(Math.max(WIDTH.min, Math.min(WIDTH.max, w, window.innerWidth * 0.5)));
const WIDE = "(min-width: 1024px)";
const onWide = (changed: () => void) => {
  const q = window.matchMedia(WIDE);
  q.addEventListener("change", changed);
  return () => q.removeEventListener("change", changed);
};

interface Place {
  x: number;
  y: number;
  docked: boolean;
  width?: number;
  folded?: boolean;
}

function save(place: Place) {
  try {
    localStorage.setItem(PLACE_KEY, JSON.stringify(place));
  } catch {
    /* storage blocked: it stays put for this visit */
  }
}

/**
 * Where the widget is on a wide screen: floating (a step from its own corner, kept inside the window) or a sidebar on the right. Dragged by its header: let go at the
 * window's right side it becomes the sidebar, and dragged out of the sidebar it floats again. Remembered.
 */
function useWidgetPlace() {
  const box = useRef<HTMLDivElement>(null);
  const [place, setPlace] = useState<Place>(() => {
    try {
      const saved = JSON.parse(localStorage.getItem(PLACE_KEY) ?? "") as Place;
      if (Number.isFinite(saved.x) && Number.isFinite(saved.y)) return { x: saved.x, y: saved.y, docked: saved.docked === true, width: typeof saved.width === "number" ? saved.width : undefined, folded: saved.folded === true };
    } catch {
      /* never moved, or storage blocked */
    }
    return { x: 0, y: 0, docked: false };
  });
  const at = useRef(place);
  /** The pointer is where letting go would dock it. */
  const [docking, setDocking] = useState(false);

  /** `to`, held back where it would put any of a floating widget off the window. */
  function clamped(to: Place): Place {
    const el = box.current;
    if (!el || to.docked || at.current.docked || getComputedStyle(el).position !== "fixed") return to;
    const r = el.getBoundingClientRect();
    const left = r.left - at.current.x;
    const top = r.top - at.current.y;
    const hold = (v: number, from: number, size: number, room: number) => Math.min(Math.max(v, EDGE - from), Math.max(EDGE - from, room - EDGE - size - from));
    return { ...to, x: hold(to.x, left, r.width, window.innerWidth), y: hold(to.y, top, r.height, window.innerHeight) };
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
    let moved = false;
    const drag = (ev: PointerEvent) => {
      if (!moved && Math.hypot(ev.clientX - start.x, ev.clientY - start.y) < 4) return;
      moved = true;
      if (at.current.docked) {
        // Out of the sidebar: it floats again with its header under the pointer (its own corner is 24px in from the top right, and it is 320px wide).
        from = { x: window.innerWidth - 184, y: 46 };
        at.current = { ...at.current, x: ev.clientX - from.x, y: ev.clientY - from.y, docked: false, folded: false };
        flushSync(() => setPlace(at.current));
      }
      move({ ...at.current, x: ev.clientX - from.x, y: ev.clientY - from.y, docked: false });
      setDocking(ev.clientX > window.innerWidth - DOCK_AT);
    };
    const drop = (ev: PointerEvent) => {
      window.removeEventListener("pointermove", drag);
      window.removeEventListener("pointerup", drop);
      window.removeEventListener("pointercancel", drop);
      setDocking(false);
      if (!moved) return;
      if (ev.type === "pointerup" && ev.clientX > window.innerWidth - DOCK_AT) move({ ...at.current, x: 0, y: 0, docked: true });
      save(at.current);
    };
    window.addEventListener("pointermove", drag);
    window.addEventListener("pointerup", drop);
    window.addEventListener("pointercancel", drop);
  }

  const wide = useSyncExternalStore(onWide, () => window.matchMedia(WIDE).matches, () => false);
  const docked = wide && place.docked;
  const width = place.width ?? WIDTH.start;
  const push = docked && !place.folded ? width : 0;
  // The page makes room for the sidebar, as it does for a docked chat (AppShell reads --omens-dock).
  useEffect(() => {
    document.documentElement.style.setProperty("--omens-dock", `${push}px`);
    return () => void document.documentElement.style.setProperty("--omens-dock", "0px");
  }, [push]);

  /** Changes the sidebar and remembers it. */
  function change(to: Partial<Place>, keep = true) {
    at.current = { ...at.current, ...to };
    setPlace(at.current);
    if (keep) save(at.current);
  }
  /** The strip on the sidebar's left edge, dragged to set its width. */
  function onResize(e: ReactPointerEvent) {
    if (e.button !== 0) return;
    e.preventDefault();
    const start = { x: e.clientX, w: width };
    const root = document.documentElement;
    root.dataset.dockDrag = "";
    const drag = (ev: PointerEvent) => change({ width: clampWidth(start.w + start.x - ev.clientX) }, false);
    const drop = () => {
      window.removeEventListener("pointermove", drag);
      window.removeEventListener("pointerup", drop);
      window.removeEventListener("pointercancel", drop);
      delete root.dataset.dockDrag;
      save(at.current);
    };
    window.addEventListener("pointermove", drag);
    window.addEventListener("pointerup", drop);
    window.addEventListener("pointercancel", drop);
  }

  return { box, wide, onPointerDown, docked, folded: place.folded === true, width, docking, change, onResize, style: docked ? ({ width } as CSSProperties) : ({ "--x": `${place.x}px`, "--y": `${place.y}px` } as CSSProperties) };
}

export function Omens({ omens, wallets, onAsk, className }: { omens: Omen[]; wallets: number | null; onAsk: (text: string) => void; className?: string }) {
  const t = useTranslations("summon");
  const money = useMoney();
  const tc = useTranslations("chat");
  const { box, wide, onPointerDown, docked, folded, docking, change, onResize, style } = useWidgetPlace();
  const body = (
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
                  <span className={cn("font-heading text-sm font-bold", o.kind === "alert" ? "text-pretty" : "truncate")}>{o.title}</span>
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
  const iconButton = "grid size-8 shrink-0 place-items-center text-muted-foreground transition-colors hover:text-foreground";
  // On a wide screen a widget floating over the page or a sidebar on its right, moved by its header; on a narrow one a box under the circle.
  const widget = (
    <div
      ref={box}
      onPointerDown={onPointerDown}
      style={style}
      className={cn(
        "lg:fixed lg:z-20",
        docked ? "top-0 right-[var(--chat-dock,0px)] flex h-dvh flex-col border-l border-foreground/10 bg-card/45 backdrop-blur-xl backdrop-saturate-150 transition-transform duration-300 ease-[cubic-bezier(0.16,1,0.3,1)] motion-reduce:transition-none" : "lg:top-6 lg:right-6 lg:w-80 lg:[translate:var(--x)_var(--y)]",
        docked && folded && "translate-x-[calc(100%+var(--chat-dock,0px))]",
        className,
        docked && "m-0 w-auto max-w-none",
      )}
    >
      {docking && <div aria-hidden className="pointer-events-none fixed inset-y-0 right-0 -z-10 w-80 border-l border-dashed border-primary bg-primary/10" />}
      {docked ? (
        <section aria-label={t("omens")} inert={folded || undefined} className="flex min-h-0 flex-1 flex-col">
          <div data-handle className="flex cursor-move touch-none items-center gap-2 border-b border-border px-4 py-3 select-none">
            <span className="grid size-10 shrink-0 place-items-center border border-border">
              <Radar className="size-5 text-primary" aria-hidden />
            </span>
            <div className="min-w-0 flex-1">
              <h2 className="truncate text-sm font-bold">{t("omens")}</h2>
              <p className="truncate text-xs text-muted-foreground">stryke.markets</p>
            </div>
            <button type="button" onClick={() => change({ docked: false })} aria-label={tc("undock")} title={tc("undock")} className={cn(iconButton, "text-primary")}>
              <PictureInPicture2 className="size-4" aria-hidden />
            </button>
            <button type="button" onClick={() => change({ folded: true })} aria-label={tc("fold")} title={tc("fold")} className={iconButton}>
              <ChevronsRight className="size-4" aria-hidden />
            </button>
          </div>
          <div className="min-h-0 flex-1 overflow-y-auto overscroll-contain [scrollbar-width:none]">{body}</div>
          <div aria-hidden onPointerDown={onResize} className="absolute top-0 -left-1 z-10 h-full w-2 cursor-col-resize touch-none transition-colors hover:bg-primary/40 active:bg-primary/60" />
        </section>
      ) : (
        <Section title={t("omens")} info={t("omensInfo")} icon={Radar} action={<GripVertical className="hidden size-4 text-muted-foreground lg:block" aria-hidden />} className="border-foreground/10 bg-secondary/45 backdrop-blur-xl backdrop-saturate-150 lg:shadow-hard" headerClassName="lg:cursor-move lg:touch-none lg:select-none">
          {body}
        </Section>
      )}
      {docked && folded && createPortal(
        <button type="button" onClick={() => change({ folded: false })} aria-label={tc("openSidebar")} title={tc("openSidebar")} className="fixed top-1/3 right-[var(--chat-dock,0px)] z-[58] grid h-14 w-6 place-items-center border border-r-0 border-border bg-card text-muted-foreground transition-colors hover:border-primary/50 hover:text-foreground">
          <ChevronLeft className="size-4" aria-hidden />
        </button>,
        document.body,
      )}
    </div>
  );
  // Over the page it is drawn on the page itself: inside the animated page it would be neither fixed to the window nor able to blur what is behind it.
  return wide ? createPortal(widget, document.body) : widget;
}
