"use client";

import { useEffect, useRef } from "react";
import { MARK } from "@/lib/brand";

/** How many slices the logo is built from, a pixel and a half apart: its thickness. */
const SLICES = 16;

/** The five points of a star in the order one stroke draws them, on a circle of radius 1. */
const STAR = Array.from({ length: 6 }, (_, i) => {
  const a = -Math.PI / 2 + i * ((4 * Math.PI) / 5);
  return [Math.cos(a), Math.sin(a)] as const;
});

/**
 * A slowly turning pentagram in its rings behind the sign-in form, the summoning mark of the landing page, with the Stryke mark swinging in depth at its centre. The pointer pushes its lines away like a finger in water,
 * and they ease back when it leaves. For less motion it stands still. The line colour follows the theme (it reads the element's CSS colour).
 */
export function PentagramField() {
  const ref = useRef<HTMLCanvasElement>(null);

  useEffect(() => {
    const canvas = ref.current;
    const ctx = canvas?.getContext("2d");
    if (!canvas || !ctx) return;
    const reduce = window.matchMedia("(prefers-reduced-motion: reduce)").matches || document.documentElement.dataset.motion === "reduce";
    const RADIUS = 170, PUSH = 34;
    let w = 0, h = 0, dpr = 1, raf = 0, turn = 0, last = 0;
    const target = { x: -9999, y: -9999, on: 0 }; // where the pointer is, and whether it is inside
    const cur = { x: -9999, y: -9999, s: 0 }; // eased position and influence strength

    // A point of the drawing, pushed away from the pointer if it is near.
    const point = (x: number, y: number, first: boolean) => {
      if (cur.s > 0.001) {
        const dx = x - cur.x, dy = y - cur.y, d = Math.hypot(dx, dy);
        if (d < RADIUS && d > 0.001) {
          const push = (1 - d / RADIUS) ** 2 * PUSH * cur.s;
          x += (dx / d) * push;
          y += (dy / d) * push;
        }
      }
      if (first) ctx.moveTo(x, y);
      else ctx.lineTo(x, y);
    };

    function draw() {
      ctx!.setTransform(dpr, 0, 0, dpr, 0, 0);
      ctx!.clearRect(0, 0, w, h);
      ctx!.strokeStyle = getComputedStyle(canvas!).color;
      ctx!.lineJoin = "round";
      const cx = w / 2, cy = h / 2, R = Math.min(w * 0.48, h * 0.44);
      const ring = (r: number, width: number) => {
        ctx!.lineWidth = width;
        ctx!.beginPath();
        for (let i = 0; i <= 180; i++) {
          const a = (i / 180) * Math.PI * 2;
          point(cx + Math.cos(a) * r, cy + Math.sin(a) * r, i === 0);
        }
        ctx!.stroke();
      };
      const star = (r: number, angle: number, width: number) => {
        const c = Math.cos(angle), s = Math.sin(angle);
        const at = STAR.map(([x, y]) => [cx + (x * c - y * s) * r, cy + (x * s + y * c) * r]);
        ctx!.lineWidth = width;
        ctx!.beginPath();
        for (let i = 0; i < 5; i++) {
          // Each edge in short pieces, so the pointer can bend it.
          for (let k = 0; k <= 48; k++) point(at[i][0] + ((at[i + 1][0] - at[i][0]) * k) / 48, at[i][1] + ((at[i + 1][1] - at[i][1]) * k) / 48, i === 0 && k === 0);
        }
        ctx!.stroke();
      };
      ring(R * 1.08, 1);
      ring(R, 1.5);
      star(R, turn, 1.5);
      ring(R * 0.382, 1);
    }

    const tick = (now: number) => {
      const dt = Math.min(0.05, (now - (last || now)) / 1000);
      last = now;
      if (!reduce) turn += dt * 0.07;
      cur.x += (target.x - cur.x) * 0.2;
      cur.y += (target.y - cur.y) * 0.2;
      cur.s += (target.on - cur.s) * 0.12;
      draw();
      raf = reduce ? 0 : requestAnimationFrame(tick);
    };

    const size = () => {
      dpr = Math.min(window.devicePixelRatio || 1, 2);
      w = canvas.clientWidth;
      h = canvas.clientHeight;
      canvas.width = Math.round(w * dpr);
      canvas.height = Math.round(h * dpr);
      draw();
    };

    const onMove = (e: PointerEvent) => {
      const r = canvas.getBoundingClientRect();
      const x = e.clientX - r.left, y = e.clientY - r.top;
      const inside = x >= -RADIUS && x <= r.width + RADIUS && y >= -RADIUS && y <= r.height + RADIUS;
      if (inside && cur.s < 0.01) { cur.x = x; cur.y = y; } // enter at the pointer instead of sliding in from far away
      target.x = x;
      target.y = y;
      target.on = inside ? 1 : 0;
    };
    const onLeave = () => { target.on = 0; };

    const ro = new ResizeObserver(size);
    ro.observe(canvas);
    size();
    const theme = new MutationObserver(draw);
    theme.observe(document.documentElement, { attributes: true, attributeFilter: ["data-theme"] });
    if (!reduce) {
      raf = requestAnimationFrame(tick);
      window.addEventListener("pointermove", onMove);
      document.documentElement.addEventListener("pointerleave", onLeave);
    }
    return () => {
      cancelAnimationFrame(raf);
      ro.disconnect();
      theme.disconnect();
      window.removeEventListener("pointermove", onMove);
      document.documentElement.removeEventListener("pointerleave", onLeave);
    };
  }, []);

  return (
    <div aria-hidden="true" className="pointer-events-none absolute inset-0 -z-10 [container-type:size]">
      <canvas ref={ref} className="absolute inset-0 size-full text-foreground opacity-[0.16]" />
      {/* The mark in the middle ring, given depth by stacking slices of it, swinging on its upright axis. Kept muted so the form reads over it. */}
      <div className="absolute inset-0 grid place-items-center [perspective:900px]">
        <div className="mark3d relative size-[min(34cqw,30cqh)] [transform-style:preserve-3d]">
          {Array.from({ length: SLICES }, (_, i) => (
            <svg key={i} viewBox={MARK.viewBox} overflow="visible" className="absolute inset-0 size-full" style={{ transform: `translateZ(${(i - SLICES / 2) * 1.5}px)` }}>
              <path d={MARK.d} fillRule="evenodd" fill={i === 0 || i === SLICES - 1 ? "color-mix(in srgb, var(--brand) 26%, var(--background))" : "color-mix(in srgb, var(--brand) 12%, var(--background))"} />
            </svg>
          ))}
        </div>
      </div>
    </div>
  );
}
