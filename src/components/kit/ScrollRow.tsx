"use client";

import { useEffect, useRef, useState, type ReactNode } from "react";
import { cn } from "@/lib/utils";

const FADE = 28; // px

/**
 * A row of things that stays on one line and scrolls sideways when there are too many for the width: a finger swipes it, and a mouse can drag it (a press on a button
 * inside it also starts a drag; the click that ends a drag is swallowed, so dragging never picks one). Its edges fade, but only on the side where there is more to see:
 * no fade at the start until it has been scrolled, none at the end once it has reached it. There is no scrollbar.
 */
export function ScrollRow({ children, className, label, hoverScroll = false }: { children: ReactNode; className?: string; label?: string; /** A mouse resting near the left or right edge scrolls the row that way. */ hoverScroll?: boolean }) {
  const box = useRef<HTMLDivElement>(null);
  const [fade, setFade] = useState({ left: false, right: false });

  useEffect(() => {
    const el = box.current;
    if (!el) return;
    const measure = () => setFade({ left: el.scrollLeft > 2, right: el.scrollLeft + el.clientWidth < el.scrollWidth - 2 });
    measure();
    el.addEventListener("scroll", measure, { passive: true });
    const ro = new ResizeObserver(measure);
    ro.observe(el);
    for (const c of Array.from(el.children)) ro.observe(c);

    let start: { x: number; left: number } | null = null;
    let moved = false;
    const down = (e: PointerEvent) => {
      if (e.pointerType !== "mouse" || e.button !== 0) return;
      start = { x: e.clientX, left: el.scrollLeft };
      moved = false;
    };
    const move = (e: PointerEvent) => {
      if (!start) return;
      const dx = e.clientX - start.x;
      if (!moved && Math.abs(dx) < 4) return;
      if (!moved) {
        moved = true;
        el.style.cursor = "grabbing";
        el.style.userSelect = "none";
      }
      el.scrollLeft = start.left - dx;
    };
    const up = () => {
      if (!start) return;
      start = null;
      el.style.cursor = "";
      el.style.userSelect = "";
      if (moved) {
        const swallow = (ev: Event) => ev.stopPropagation();
        el.addEventListener("click", swallow, { capture: true, once: true });
        setTimeout(() => el.removeEventListener("click", swallow, { capture: true }), 0);
      }
    };
    // Resting the mouse near an edge scrolls that way, faster the closer to the edge. A drag in progress takes over.
    let speed = 0;
    let raf = 0;
    const tick = () => {
      el.scrollLeft += speed;
      raf = speed === 0 ? 0 : requestAnimationFrame(tick);
    };
    const hover = (e: PointerEvent) => {
      if (!hoverScroll || e.pointerType !== "mouse" || start) return;
      const r = el.getBoundingClientRect();
      const zone = Math.min(72, r.width / 4);
      const fromLeft = e.clientX - r.left;
      const fromRight = r.right - e.clientX;
      speed = fromLeft < zone ? -Math.ceil(((zone - fromLeft) / zone) * 8) : fromRight < zone ? Math.ceil(((zone - fromRight) / zone) * 8) : 0;
      if (speed !== 0 && raf === 0) raf = requestAnimationFrame(tick);
    };
    const leave = () => {
      speed = 0;
    };
    el.addEventListener("pointermove", hover);
    el.addEventListener("pointerleave", leave);
    el.addEventListener("pointerdown", down);
    window.addEventListener("pointermove", move);
    window.addEventListener("pointerup", up);
    window.addEventListener("pointercancel", up);
    return () => {
      ro.disconnect();
      el.removeEventListener("scroll", measure);
      speed = 0;
      cancelAnimationFrame(raf);
      el.removeEventListener("pointermove", hover);
      el.removeEventListener("pointerleave", leave);
      el.removeEventListener("pointerdown", down);
      window.removeEventListener("pointermove", move);
      window.removeEventListener("pointerup", up);
      window.removeEventListener("pointercancel", up);
    };
  }, [hoverScroll]);

  const mask = `linear-gradient(to right, ${fade.left ? "transparent" : "#000"}, #000 ${fade.left ? FADE : 0}px, #000 calc(100% - ${fade.right ? FADE : 0}px), ${fade.right ? "transparent" : "#000"})`;
  return (
    <div
      ref={box}
      role="group"
      aria-label={label}
      className={cn("flex cursor-grab touch-pan-x flex-nowrap items-center gap-2 overflow-x-auto overscroll-x-contain [scrollbar-width:none] [&::-webkit-scrollbar]:hidden [&>*]:shrink-0", className)}
      style={{ maskImage: mask, WebkitMaskImage: mask }}
    >
      {children}
    </div>
  );
}
