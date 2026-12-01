"use client";

import { useEffect, useRef, useState, type ReactNode } from "react";
import { cn } from "@/lib/utils";

/**
 * One line of text that never wraps. When it is wider than its box it slides to show the end, waits, and slides back (the `marquee-ping` animation in globals.css);
 * when it fits it stays still. The edges fade only on the side where there is more to see: no fade at the start on the left, none at the end on the right (the
 * `marquee-box` animation moves the two fades in step with the slide). Pointing at it pauses it. The slide stops when animations are reduced. With `onHover` it does the
 * opposite: it sits still, and slides (with the fades moving in step) only while it is pointed at, then slides back.
 */
export function Marquee({ children, className, onHover = false }: { children: ReactNode; className?: string; /** Stays still until it is pointed at; then it slides to show the end, and slides back when the pointer leaves. */ onHover?: boolean }) {
  const box = useRef<HTMLDivElement>(null);
  const text = useRef<HTMLSpanElement>(null);
  const [shift, setShift] = useState(0);

  useEffect(() => {
    const measure = () => setShift(Math.max(0, Math.ceil((text.current?.scrollWidth ?? 0) - (box.current?.clientWidth ?? 0))));
    measure();
    const ro = new ResizeObserver(measure);
    if (box.current) ro.observe(box.current);
    if (text.current) ro.observe(text.current);
    return () => ro.disconnect();
  }, [children]);

  return (
    <div
      ref={box}
      className={cn("overflow-hidden whitespace-nowrap", shift > 0 && (onHover ? "marquee-hover" : "marquee-box"), className)}
      style={shift > 0 ? ({ "--shift": `-${shift}px`, "--dur": `${Math.max(6, 3 + shift / 18)}s`, "--slide": `${Math.max(1.2, shift / 60)}s` } as React.CSSProperties) : undefined}
    >
      <span ref={text} className={cn("inline-block", shift > 0 && (onHover ? "marquee-slide" : "marquee-ping"))}>
        {children}
      </span>
    </div>
  );
}
