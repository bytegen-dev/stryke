"use client";

import { useEffect, useSyncExternalStore } from "react";

/**
 * The right sidebar: chats and the Omens widget, stacked one above another, up to five. They share one width and fold away together. Each draws itself in its own slice
 * of the column; this keeps who is in it and in what order, remembered in this browser, and makes the page leave room.
 */
export const DOCK_MAX_ITEMS = 5;
export const DOCK_WIDTH = { start: 320, min: 280, max: 560 };
/** The bar across the top of the sidebar, with the control for all of it. */
export const DOCK_BAR = "2.5rem";
/** How the panel and what is in it move: all by the same rule, so that they move as one. */
export const DOCK_MOTION = "transition-[translate,top,height] duration-300 ease-[cubic-bezier(0.16,1,0.3,1)] motion-reduce:transition-none";
/** How close to the window's right side a drag lets go to land in the sidebar. */
export const DOCK_DROP = 48;
/** With less than this left beside it the sidebar floats over the page, does not push it, and folds away when left. */
export const PUSH_PAGE_FROM = 1180;

const KEY = "stryke:right-dock";

export const clampDock = (w: number) => Math.round(Math.max(DOCK_WIDTH.min, Math.min(DOCK_WIDTH.max, w, typeof window === "undefined" ? DOCK_WIDTH.max : window.innerWidth * 0.5)));

interface Dock {
  items: string[];
  width: number;
  folded: boolean;
  /** The floating widget was touched last, so it is above the floating chat windows. */
  widgetFront: boolean;
  /** Those on the screen now (a widget belongs to one screen), in the sidebar's order. */
  shown: string[];
}

const EMPTY: Dock = { items: [], width: DOCK_WIDTH.start, folded: false, widgetFront: false, shown: [] };
let dock: Dock = EMPTY;
let read = false;
const present = new Set<string>();
const listeners = new Set<() => void>();

function load(): Dock {
  if (read || typeof window === "undefined") return dock;
  read = true;
  try {
    const saved = JSON.parse(localStorage.getItem(KEY) ?? "null") as Partial<Dock> | null;
    // Before there was a stack, one chat could be docked: it starts the stack.
    const before = localStorage.getItem("replay:agent-docked");
    const width = Number(saved?.width ?? localStorage.getItem("replay:agent-dock-width"));
    const items = saved?.items ?? (before ? [before] : []);
    dock = { ...dock, items: items.filter((x) => typeof x === "string").slice(0, DOCK_MAX_ITEMS), width: width > 0 ? clampDock(width) : DOCK_WIDTH.start, folded: saved?.folded === true };
  } catch {
    /* nothing remembered */
  }
  return dock;
}

function apply(to: Partial<Dock>, keep = true) {
  const next = { ...load(), ...to };
  next.shown = next.items.filter((x) => present.has(x));
  dock = next;
  if (keep) {
    try {
      localStorage.setItem(KEY, JSON.stringify({ items: next.items, width: next.width, folded: next.folded }));
    } catch {
      /* storage blocked: it holds for this visit */
    }
  }
  // AppShell reads this and gives the sidebar its width.
  const push = next.shown.length > 0 && !next.folded && window.innerWidth - next.width >= PUSH_PAGE_FROM;
  document.documentElement.style.setProperty("--chat-dock", push ? `${next.width}px` : "0px");
  listeners.forEach((f) => f());
}

export const rightDock = {
  /** The stacked items on the screen now, from the top. */
  shown: () => load().shown,
  /** Adds to the bottom of the stack; false when it is full. */
  add(id: string): boolean {
    const { items } = load();
    if (items.includes(id)) return (apply({ folded: false }), true);
    if (items.filter((x) => present.has(x)).length >= DOCK_MAX_ITEMS) return false;
    // Room is made by forgetting what is not on any screen now.
    const kept = items.length >= DOCK_MAX_ITEMS ? items.filter((x) => present.has(x)) : items;
    apply({ items: [...kept, id], folded: false });
    return true;
  },
  remove(id: string) {
    apply({ items: load().items.filter((x) => x !== id) });
  },
  replace(id: string, by: string) {
    const items = load().items;
    apply({ items: items.includes(by) ? items : items.map((x) => (x === id ? by : x)), folded: false });
  },
  setWidth(width: number, keep = true) {
    apply({ width: clampDock(width) }, keep);
  },
  /** Floating windows and the widget take turns on top: the last one touched. */
  setWidgetFront(widgetFront: boolean) {
    if (load().widgetFront !== widgetFront) apply({ widgetFront }, false);
  },
  setFolded(folded: boolean) {
    apply({ folded });
  },
};

const subscribe = (f: () => void) => {
  listeners.add(f);
  return () => void listeners.delete(f);
};

export function useRightDock(): Dock {
  return useSyncExternalStore(subscribe, load, () => EMPTY);
}

/** Says an item is on the screen for as long as the caller is, so that it takes a slice of the sidebar when it is in the stack. */
export function useInDock(ids: string[]) {
  const key = ids.join(",");
  useEffect(() => {
    const mine = key ? key.split(",") : [];
    mine.forEach((x) => present.add(x));
    apply({}, false);
    const fit = () => apply({}, false);
    window.addEventListener("resize", fit);
    return () => {
      mine.forEach((x) => present.delete(x));
      window.removeEventListener("resize", fit);
      apply({}, false);
    };
  }, [key]);
}

/** The slice of the column that is an item's: its top and height, or null when it is not in the sidebar. */
export function dockSlot(dock: Dock, id: string): { top: string; height: string; first: boolean } | null {
  const i = dock.shown.indexOf(id);
  if (i < 0) return null;
  const each = `((100dvh - ${DOCK_BAR}) / ${dock.shown.length})`;
  return { top: `calc(${DOCK_BAR} + ${each} * ${i})`, height: `calc(${each})`, first: i === 0 };
}
