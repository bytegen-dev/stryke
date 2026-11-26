"use client";

import { useLayoutEffect, useRef, useState, type ReactNode } from "react";
import { cn } from "@/lib/utils";

/**
 * One line of big text that shrinks to fit the width it is given, instead of wrapping or running out of its box, and grows back to full size when there is room (a
 * wider window, or a shorter number). It never goes below half size; past that the box clips it. The height stays that of full size, so tiles keep one height.
 */
export function FitText({ children, className }: { children: ReactNode; className?: string }) {
  const box = useRef<HTMLDivElement>(null);
  const text = useRef<HTMLSpanElement>(null);
  const [scale, setScale] = useState(1);

  useLayoutEffect(() => {
    const fit = () => {
      const room = box.current?.clientWidth ?? 0;
      const need = text.current?.scrollWidth ?? 0;
      setScale(room > 0 && need > room ? Math.max(0.5, room / need) : 1);
    };
    fit();
    const ro = new ResizeObserver(fit);
    if (box.current) ro.observe(box.current);
    if (text.current) ro.observe(text.current);
    return () => ro.disconnect();
  }, [children]);

  return (
    <div ref={box} className={cn("overflow-hidden whitespace-nowrap", className)}>
      <span ref={text} className="inline-block origin-left" style={scale < 1 ? { transform: `scale(${scale})` } : undefined}>
        {children}
      </span>
    </div>
  );
}
