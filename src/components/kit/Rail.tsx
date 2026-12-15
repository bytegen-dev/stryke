"use client";

import { ChevronLeft, ChevronRight } from "lucide-react";
import { useEffect, useRef, useState, type ReactNode } from "react";
import { motionReduced } from "@/lib/settings.ts";
import { cn } from "@/lib/utils";

/** How much of each side fades away when there is more that way. */
const FADE = "3rem";

/**
 * A row that scrolls sideways. A side with more past it fades out and carries a button that brings it in; a side at its end has neither.
 */
export function Rail({ children, previous, next, className }: { children: ReactNode; /** What the two buttons are called. */ previous: string; next: string; className?: string }) {
  const row = useRef<HTMLDivElement>(null);
  const [more, setMore] = useState({ left: false, right: false });
  const look = () => {
    const el = row.current;
    if (!el) return;
    const left = el.scrollLeft > 1;
    const right = el.scrollLeft < el.scrollWidth - el.clientWidth - 1;
    setMore((m) => (m.left === left && m.right === right ? m : { left, right }));
  };
  useEffect(() => {
    const el = row.current;
    if (!el) return;
    const ro = new ResizeObserver(look);
    ro.observe(el);
    return () => ro.disconnect();
  }, []);
  const go = (way: 1 | -1) => row.current?.scrollBy({ left: way * row.current.clientWidth * 0.8, behavior: motionReduced() ? "auto" : "smooth" });
  const mask = `linear-gradient(to right, transparent, black ${more.left ? FADE : "0px"}, black calc(100% - ${more.right ? FADE : "0px"}), transparent)`;
  const button = "absolute! top-1/2 z-10 cut-card grid size-8 -translate-y-1/2 place-items-center text-muted-foreground [--cut:9px] transition-[opacity,scale,translate,color] duration-200 motion-reduce:transition-none hover:text-foreground hover:[--edge:color-mix(in_oklab,var(--primary)_50%,var(--border))]";

  return (
    <div className={cn("relative min-w-0", className)}>
      <div ref={row} onScroll={look} style={{ maskImage: mask }} className="flex snap-x scroll-px-2 gap-2 overflow-x-auto px-2 overflow-y-hidden overscroll-x-contain [scrollbar-width:none]">
        {children}
      </div>
      {/* Always there, so that they can leave as smoothly as they come; one that is not wanted can't be reached. */}
      <button type="button" onClick={() => go(-1)} inert={!more.left} aria-label={previous} className={cn(button, "left-0 -translate-x-1/2", !more.left && "pointer-events-none -translate-x-0 scale-75 opacity-0")}>
        <ChevronLeft className="size-4" aria-hidden />
      </button>
      <button type="button" onClick={() => go(1)} inert={!more.right} aria-label={next} className={cn(button, "right-0 translate-x-1/2", !more.right && "pointer-events-none translate-x-0 scale-75 opacity-0")}>
        <ChevronRight className="size-4" aria-hidden />
      </button>
    </div>
  );
}
