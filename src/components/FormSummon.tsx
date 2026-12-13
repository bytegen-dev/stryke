"use client";

import { useEffect, useRef } from "react";

/** A pentagram on a circle of radius 100, drawn in one stroke. */
const STAR = "M0 -100 L58.8 80.9 L-95.1 -30.9 L95.1 -30.9 L-58.8 80.9 Z";

/** A spring that overshoots and settles. */
type Spring = { at: number; to: number; speed: number };
const spring = (): Spring => ({ at: 0, to: 0, speed: 0 });
function pull(s: Spring, dt: number, stiff: number, drag: number) {
  s.speed += ((s.to - s.at) * stiff - s.speed * drag) * dt;
  s.at += s.speed * dt;
}

/**
 * The summoning mark of the landing page's footer, on the sign-in side: a glowing pentagram in its ring that the pointer drags about behind the form. It trails
 * on a spring, stretches the way it is going, spins faster when flung, and pops in and out. It is clipped to its own side. For less motion it neither spins nor springs.
 */
export function FormSummon() {
  const box = useRef<HTMLDivElement>(null);
  const mark = useRef<SVGGElement>(null);

  useEffect(() => {
    const el = box.current;
    const host = el?.parentElement;
    const g = mark.current;
    if (!el || !host || !g) return;
    const still = window.matchMedia("(prefers-reduced-motion: reduce)").matches || document.documentElement.dataset.motion === "reduce";
    const x = spring(), y = spring(), size = spring();
    let turn = 0, last = 0, frame = 0;

    const step = (now: number) => {
      const dt = Math.min(0.032, (now - (last || now)) / 1000);
      last = now;
      if (still) {
        for (const s of [x, y, size]) s.at = s.to;
      } else {
        pull(x, dt, 120, 11);
        pull(y, dt, 120, 11);
        pull(size, dt, 190, 10);
        turn += dt * (40 + Math.min(260, Math.hypot(x.speed, y.speed) * 0.25));
      }
      const way = (Math.atan2(y.speed, x.speed) * 180) / Math.PI;
      const stretch = still ? 0 : Math.min(0.32, Math.hypot(x.speed, y.speed) / 4500);
      const radius = Math.min(150, Math.max(90, el.clientWidth * 0.22));
      const scale = (Math.max(0, size.at) * radius) / 100;
      g.setAttribute("transform", `translate(${x.at} ${y.at}) rotate(${way}) scale(${1 + stretch} ${1 - stretch}) rotate(${turn - way}) scale(${scale})`);
      const gone = size.to === 0 && Math.abs(size.at) < 0.005 && Math.abs(size.speed) < 0.05;
      frame = gone || (still && size.to === size.at) ? 0 : requestAnimationFrame(step);
      if (!frame) last = 0;
    };
    const run = () => {
      if (!frame) frame = requestAnimationFrame(step);
    };
    const aim = (e: PointerEvent) => {
      const r = host.getBoundingClientRect();
      x.to = e.clientX - r.left;
      y.to = e.clientY - r.top;
      // Arriving, it starts where the pointer is, not from wherever it was left.
      if (size.to === 0 && size.at < 0.05) {
        x.at = x.to;
        y.at = y.to;
      }
      size.to = 1;
      run();
    };
    const leave = () => {
      size.to = 0;
      run();
    };
    const events = [["pointermove", aim], ["pointerdown", aim], ["pointerleave", leave], ["pointercancel", leave]] as const;
    for (const [name, fn] of events) host.addEventListener(name, fn);
    return () => {
      cancelAnimationFrame(frame);
      for (const [name, fn] of events) host.removeEventListener(name, fn);
    };
  }, []);

  return (
    <div ref={box} aria-hidden="true" className="pointer-events-none absolute inset-0 -z-10 overflow-hidden text-primary [mask-image:linear-gradient(to_right,transparent,#000_clamp(48px,22%,150px),#000_calc(100%-clamp(48px,22%,150px)),transparent)]">
      <svg className="size-full" focusable={false}>
        <g ref={mark} transform="scale(0)" fill="none" stroke="currentColor" strokeLinejoin="round">
          <g strokeWidth="9" opacity="0.3" className="blur-[6px]">
            <path d={STAR} />
            <circle r="104" />
          </g>
          <g strokeWidth="1.5" opacity="0.45">
            <path d={STAR} vectorEffect="non-scaling-stroke" />
            <circle r="104" vectorEffect="non-scaling-stroke" />
          </g>
        </g>
      </svg>
    </div>
  );
}
