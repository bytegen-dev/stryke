/**
 * Where a CoTrader's chat window is on a wide screen, and how big: pure rules for keeping it on the screen, between a smallest and a largest size, while it is dragged
 * and resized. The page passes the size of its window each time, so the rules run on fixed numbers in tests.
 */

export interface Rect {
  x: number;
  y: number;
  w: number;
  h: number;
}
export interface Viewport {
  w: number;
  h: number;
}
/** A remembered window: its place, and the size of the screen it was put on (so it can follow a screen that has changed size). */
export type Stored = Rect & { vw?: number; vh?: number };
export type Edge = "n" | "s" | "e" | "w" | "ne" | "nw" | "se" | "sw";

/** The smallest and largest a chat window may be, and the room kept at the screen's edge. */
export const MIN_W = 320;
export const MIN_H = 340;
export const MAX_W = 720;
export const MAX_H = 900;
export const EDGE = 8;
/** The size a window starts with, and how far each new one is moved up and left of the last so they do not sit exactly on one another. */
export const DEFAULT_W = 384;
export const DEFAULT_H = 544;
export const CASCADE = 28;
/** How many chats may be pinned to the screen at once. */
export const MAX_PINNED = 5;

const clamp = (n: number, lo: number, hi: number) => Math.min(Math.max(n, lo), Math.max(lo, hi));

/** The largest a window may be on this screen: the overall largest, or what fits with room at the edges. Never less than the smallest. */
export function sizeLimits(v: Viewport): { maxW: number; maxH: number } {
  return { maxW: Math.max(MIN_W, Math.min(MAX_W, v.w - 2 * EDGE)), maxH: Math.max(MIN_H, Math.min(MAX_H, v.h - 2 * EDGE)) };
}

/** A window kept inside the limits: between the smallest and largest size, and wholly on the screen. */
export function fit(r: Rect, v: Viewport): Rect {
  const { maxW, maxH } = sizeLimits(v);
  const w = clamp(r.w, MIN_W, maxW);
  const h = clamp(r.h, MIN_H, maxH);
  return { w, h, x: clamp(r.x, EDGE, v.w - w - EDGE), y: clamp(r.y, EDGE, v.h - h - EDGE) };
}

/** Where a window with no remembered place starts: the bottom right corner, the way the chat has always opened, and moved up and left by `order` steps. */
export function defaultRect(order: number, v: Viewport): Rect {
  const h = Math.min(DEFAULT_H, v.h - 64);
  return fit({ x: v.w - DEFAULT_W - 24 - order * CASCADE, y: v.h - h - 24 - order * CASCADE, w: DEFAULT_W, h }, v);
}

/** The window as it is after an edge or corner is dragged by (dx, dy) from `start`: the dragged sides move, the opposite ones stay, and the limits hold. */
export function resize(edge: Edge, start: Rect, dx: number, dy: number, v: Viewport): Rect {
  const { maxW, maxH } = sizeLimits(v);
  let { x, y, w, h } = start;
  if (edge.includes("e")) w = clamp(start.w + dx, MIN_W, maxW);
  if (edge.includes("s")) h = clamp(start.h + dy, MIN_H, maxH);
  if (edge.includes("w")) {
    w = clamp(start.w - dx, MIN_W, maxW);
    x = start.x + start.w - w;
  }
  if (edge.includes("n")) {
    h = clamp(start.h - dy, MIN_H, maxH);
    y = start.y + start.h - h;
  }
  return fit({ x, y, w, h }, v);
}

/**
 * Where a remembered window goes on a screen of a different size: it keeps its distance from the side of the screen it is nearer to (a window in the right half stays the same
 * distance from the right edge, one in the lower half from the bottom), then is brought onto the screen. Worked out from what was stored each time, so a screen that
 * grows back brings the window back to where it was put.
 */
export function adapt(r: Stored, v: Viewport): Rect {
  const { vw, vh } = r;
  if (!vw || !vh || (vw === v.w && vh === v.h)) return fit(r, v);
  const x = r.x + r.w / 2 > vw / 2 ? v.w - (vw - r.x - r.w) - r.w : r.x;
  const y = r.y + r.h / 2 > vh / 2 ? v.h - (vh - r.y - r.h) - r.h : r.y;
  return fit({ ...r, x, y }, v);
}

/** The ids of the pinned chats, from what was stored: only text ids, no repeats, at most the most that may be pinned. */
export function parsePinned(raw: unknown): string[] {
  if (!Array.isArray(raw)) return [];
  return [...new Set(raw.filter((x): x is string => typeof x === "string"))].slice(-MAX_PINNED);
}

/** The remembered windows, from what was stored: only entries made of whole numbers are kept, the rest is dropped. */
export function parseRects(raw: unknown): Record<string, Stored> {
  const out: Record<string, Stored> = {};
  if (!raw || typeof raw !== "object") return out;
  for (const [id, r] of Object.entries(raw as Record<string, unknown>)) {
    const q = r as Partial<Rect> | null;
    if (q && [q.x, q.y, q.w, q.h].every((n) => typeof n === "number" && Number.isFinite(n))) {
      out[id] = { x: q.x!, y: q.y!, w: q.w!, h: q.h! };
      const v = r as { vw?: unknown; vh?: unknown };
      if (typeof v.vw === "number" && typeof v.vh === "number" && v.vw > 0 && v.vh > 0) Object.assign(out[id], { vw: v.vw, vh: v.vh });
    }
  }
  return out;
}
