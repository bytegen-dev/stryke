"use client";

import { useRef } from "react";
import { cn } from "@/lib/utils";

/**
 * A slider for a number in a range, in the app's own square style (not the browser's). Drag it, or click the track, or use the arrow keys (Home and End go to the ends).
 * `onChange` gets whole steps.
 */
export function Slider({ value, onChange, min = 0, max = 100, step = 5, label, disabled = false, className }: { value: number; onChange: (v: number) => void; min?: number; max?: number; step?: number; label: string; disabled?: boolean; className?: string }) {
  const track = useRef<HTMLDivElement>(null);
  const share = (value - min) / (max - min);
  const from = (clientX: number) => {
    const r = track.current?.getBoundingClientRect();
    if (!r || r.width === 0) return;
    const p = Math.min(1, Math.max(0, (clientX - r.left) / r.width));
    onChange(Math.min(max, Math.max(min, Math.round((min + p * (max - min)) / step) * step)));
  };
  return (
    <div
      role="slider"
      tabIndex={disabled ? -1 : 0}
      aria-label={label}
      aria-valuemin={min}
      aria-valuemax={max}
      aria-valuenow={value}
      aria-disabled={disabled}
      className={cn("group relative flex h-8 w-full touch-none items-center outline-none", disabled ? "pointer-events-none opacity-40" : "cursor-pointer", className)}
      onPointerDown={(e) => {
        e.currentTarget.setPointerCapture(e.pointerId);
        from(e.clientX);
      }}
      onPointerMove={(e) => e.buttons === 1 && from(e.clientX)}
      onKeyDown={(e) => {
        const delta = e.key === "ArrowRight" || e.key === "ArrowUp" ? step : e.key === "ArrowLeft" || e.key === "ArrowDown" ? -step : 0;
        if (delta) {
          e.preventDefault();
          onChange(Math.min(max, Math.max(min, value + delta)));
        } else if (e.key === "Home" || e.key === "End") {
          e.preventDefault();
          onChange(e.key === "Home" ? min : max);
        }
      }}
    >
      <div ref={track} className="relative h-1.5 w-full border border-border bg-background/60">
        <div className="absolute inset-y-0 left-0 bg-primary" style={{ width: `${share * 100}%` }} />
        <div className="absolute top-1/2 size-4 -translate-x-1/2 -translate-y-1/2 border border-primary bg-card transition-colors group-focus-visible:ring-2 group-focus-visible:ring-ring group-hover:bg-primary" style={{ left: `${share * 100}%` }} />
      </div>
    </div>
  );
}
