"use client";

import { useLayoutEffect, useRef } from "react";
import { cn } from "@/lib/utils";

/**
 * Tabs in the underline style, the Trades screen's: names in a row over a line, and a mint bar under the open one that slides to the next when another is chosen. For a big
 * screen with several parts.
 */
export function Tabs<T extends string>({ tabs, value, onChange, label, className }: { tabs: { id: T; label: React.ReactNode }[]; value: T; onChange: (id: T) => void; label: string; className?: string }) {
  const list = useRef<HTMLDivElement>(null);
  const bar = useRef<HTMLSpanElement>(null);
  const placed = useRef(false);
  useLayoutEffect(() => {
    const place = (animate: boolean) => {
      const open = list.current?.querySelector<HTMLElement>('[role="tab"][aria-selected="true"]');
      const line = bar.current;
      if (!open || !line) return;
      line.style.transition = animate ? "" : "none";
      line.style.width = `${open.offsetWidth}px`;
      line.style.transform = `translateX(${open.offsetLeft}px)`;
      line.style.opacity = "1";
    };
    // The first time it just appears under the open tab; after that, choosing a tab slides it.
    place(placed.current);
    placed.current = true;
    const onResize = () => place(false);
    window.addEventListener("resize", onResize);
    return () => window.removeEventListener("resize", onResize);
  }, [value]);
  return (
    <div ref={list} role="tablist" aria-label={label} className={cn("relative flex items-center gap-6 border-b border-border", className)}>
      <span ref={bar} aria-hidden className="pointer-events-none absolute -bottom-px left-0 h-0.5 bg-primary opacity-0 transition-[transform,width] duration-300 ease-[cubic-bezier(0.16,1,0.3,1)] motion-reduce:transition-none" />
      {tabs.map((t) => (
        <button
          key={t.id}
          type="button"
          role="tab"
          aria-selected={value === t.id}
          onClick={() => onChange(t.id)}
          className={cn("relative -mb-px inline-flex h-11 items-center gap-2 border-b-2 border-transparent px-1 text-sm font-bold transition-colors", value === t.id ? "text-foreground" : "text-muted-foreground hover:text-foreground")}
        >
          {t.label}
        </button>
      ))}
    </div>
  );
}
