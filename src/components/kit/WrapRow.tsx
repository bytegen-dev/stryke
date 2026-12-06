"use client";

import { useLayoutEffect, useRef, useState } from "react";
import { cn } from "@/lib/utils";

/**
 * A header row with a main part and an aside that wraps below it when there is no room, with the aside told whether it has dropped (`wrapped`), measured as it is drawn and
 * again on every resize, so it can line up one way while it shares the line (right) and another once it sits below (left).
 */
export function WrapRow({ main, aside, className }: { main: React.ReactNode; aside: (wrapped: boolean) => React.ReactNode; className?: string }) {
  const row = useRef<HTMLDivElement>(null);
  const [wrapped, setWrapped] = useState(false);
  useLayoutEffect(() => {
    const el = row.current;
    if (!el) return;
    const measure = () => {
      const [first, ...rest] = [...el.children] as HTMLElement[];
      setWrapped(rest.some((k) => k.offsetTop >= first.offsetTop + first.offsetHeight - 1));
    };
    measure();
    const ro = new ResizeObserver(measure);
    ro.observe(el);
    [...el.children].forEach((k) => ro.observe(k));
    return () => ro.disconnect();
  }, []);
  return (
    <div ref={row} className={cn("flex flex-wrap items-center justify-between gap-4", className)}>
      {main}
      {aside(wrapped)}
    </div>
  );
}
