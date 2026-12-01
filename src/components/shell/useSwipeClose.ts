"use client";

import { useEffect, useRef } from "react";

/**
 * Swiping a side panel (the menu on a phone) to the left closes it, the way a phone's own menus do: the panel follows the finger, the dimming behind it fades with it, and on
 * release it goes the rest of the way if it was pulled far enough or flicked (otherwise it springs back). Only a touch or pen drag counts, and only when it is mostly sideways, so
 * scrolling the menu up and down is untouched. Give the refs to the panel (it needs `touch-pan-y`) and to the dimming behind it.
 */
export function useSwipeClose<P extends HTMLElement, B extends HTMLElement>(open: boolean, onClose: () => void) {
  const panel = useRef<P>(null);
  const backdrop = useRef<B>(null);
  const close = useRef(onClose);
  useEffect(() => {
    close.current = onClose;
  });

  useEffect(() => {
    const el = panel.current;
    if (!el || !open) return;
    let start: { x: number; y: number; at: number } | null = null;
    let dragging = false;
    let dx = 0;
    const dim = (opacity: string, transition: string) => {
      if (!backdrop.current) return;
      backdrop.current.style.transition = transition;
      backdrop.current.style.opacity = opacity;
    };
    const down = (e: PointerEvent) => {
      if (e.pointerType === "mouse") return;
      start = { x: e.clientX, y: e.clientY, at: performance.now() };
      dragging = false;
      dx = 0;
    };
    const move = (e: PointerEvent) => {
      if (!start) return;
      const mx = e.clientX - start.x;
      const my = e.clientY - start.y;
      if (!dragging) {
        if (Math.abs(my) > 10 && Math.abs(my) >= Math.abs(mx)) {
          start = null; // going up or down: the menu scrolls
          return;
        }
        if (!(mx < -10 && Math.abs(mx) > Math.abs(my) * 1.2)) return;
        dragging = true;
        try {
          el.setPointerCapture(e.pointerId);
        } catch {
          /* the drag still follows the moves it is sent */
        }
        el.style.transition = "none";
      }
      dx = Math.min(0, mx);
      el.style.transform = `translateX(${dx}px)`;
      dim(String(Math.max(0, 1 + dx / el.getBoundingClientRect().width)), "none");
    };
    const end = () => {
      if (!start) return;
      const was = dragging;
      const elapsed = Math.max(1, performance.now() - start.at);
      start = null;
      dragging = false;
      if (!was) return;
      const far = dx < -el.getBoundingClientRect().width * 0.35 || dx / elapsed < -0.5;
      if (far) {
        // Out the rest of the way, and the menu's own state follows as it goes.
        el.style.transition = "transform 220ms ease-out";
        el.style.transform = "translateX(-100%)";
        dim("0", "opacity 220ms ease-out");
        close.current();
        setTimeout(() => {
          el.style.transition = "";
          el.style.transform = "";
          dim("", "");
        }, 320);
      } else {
        // Not far enough: back to where it was.
        el.style.transition = "";
        el.style.transform = "";
        dim("", "");
      }
    };
    el.addEventListener("pointerdown", down);
    el.addEventListener("pointermove", move);
    el.addEventListener("pointerup", end);
    el.addEventListener("pointercancel", end);
    return () => {
      el.removeEventListener("pointerdown", down);
      el.removeEventListener("pointermove", move);
      el.removeEventListener("pointerup", end);
      el.removeEventListener("pointercancel", end);
    };
  }, [open]);

  return { panel, backdrop };
}
