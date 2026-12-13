"use client";

import { useEffect, useRef } from "react";
import { MARK } from "@/lib/brand";

/** How far it turns toward the pointer, in degrees: enough to feel alive, never far enough to be seen edge on. */
const YAW = 26;
const PITCH = 16;

/** How many slices the logo is built from, a pixel and a half apart: its thickness. */
const SLICES = 20;

/**
 * The Stryke mark given depth by stacking slices of it, turning to follow the pointer. It is drawn in the current text colour mixed into the theme's, its sides
 * lighter than its faces, so it sits quietly on the theme-colour panel. Give it a size.
 */
export function Mark3d({ className = "" }: { className?: string }) {
  const box = useRef<HTMLDivElement>(null);
  const body = useRef<HTMLDivElement>(null);

  useEffect(() => {
    const el = box.current;
    const mark = body.current;
    if (!el || !mark) return;
    if (window.matchMedia("(prefers-reduced-motion: reduce)").matches || document.documentElement.dataset.motion === "reduce") return;

    const target = { x: 0, y: 0 }; // where the pointer is, from -1 to 1 either side of the mark
    const at = { x: 0, y: 0, vx: 0, vy: 0 };
    let raf = 0;
    let last = 0;

    // A critically damped spring: it sets off quickly, settles softly and never overshoots. It only runs while there is somewhere to go.
    const tick = (now: number) => {
      const dt = Math.min(0.032, (now - (last || now - 16)) / 1000);
      last = now;
      for (const k of ["x", "y"] as const) {
        const v = k === "x" ? "vx" : "vy";
        at[v] += (60 * (target[k] - at[k]) - 15.5 * at[v]) * dt;
        at[k] += at[v] * dt;
      }
      mark.style.transform = `rotateY(${at.x * YAW}deg) rotateX(${-at.y * PITCH}deg)`;
      const still = Math.abs(target.x - at.x) + Math.abs(target.y - at.y) + Math.abs(at.vx) + Math.abs(at.vy) < 0.002;
      raf = still ? 0 : requestAnimationFrame(tick);
      if (still) last = 0;
    };
    const go = () => {
      if (!raf) raf = requestAnimationFrame(tick);
    };
    const onMove = (e: PointerEvent) => {
      const r = el.getBoundingClientRect();
      // Eased toward the limit, so a pointer far away leans it only a little more than one nearby.
      target.x = Math.tanh((e.clientX - (r.left + r.width / 2)) / 420);
      target.y = Math.tanh((e.clientY - (r.top + r.height / 2)) / 420);
      go();
    };
    const onLeave = () => {
      target.x = 0;
      target.y = 0;
      go();
    };
    window.addEventListener("pointermove", onMove);
    document.documentElement.addEventListener("pointerleave", onLeave);
    return () => {
      cancelAnimationFrame(raf);
      window.removeEventListener("pointermove", onMove);
      document.documentElement.removeEventListener("pointerleave", onLeave);
    };
  }, []);

  return (
    <div ref={box} aria-hidden="true" className={`[perspective:900px] ${className}`}>
      <div ref={body} className="relative size-full [transform-style:preserve-3d]">
        {Array.from({ length: SLICES }, (_, i) => (
          <svg key={i} viewBox={MARK.viewBox} overflow="visible" className="absolute inset-0 size-full" style={{ transform: `translateZ(${(i - SLICES / 2) * 1.5}px)` }}>
            <path d={MARK.d} fillRule="evenodd" style={{ fill: `color-mix(in srgb, currentColor ${i === SLICES - 1 || i === 0 ? 72 : 46}%, var(--primary))` }} />
          </svg>
        ))}
      </div>
    </div>
  );
}
