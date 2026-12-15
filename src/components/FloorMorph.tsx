"use client";

import { useEffect, useRef } from "react";

/** How many points the outline and the ring are each drawn with. */
const N = 72;
const CUT = 24;

type Point = [number, number];

/** `N` points evenly along the panel's cut outline, clockwise from the middle of the top edge (where the ring's points start too). */
function outline(w: number, h: number, cut: number): Point[] {
  const c: Point[] = [[w / 2, 1], [w - 1, 1], [w - 1, h - cut], [w - cut, h - 1], [1, h - 1], [1, cut], [cut, 1], [w / 2, 1]];
  const lengths = c.slice(1).map(([x, y], i) => Math.hypot(x - c[i][0], y - c[i][1]));
  const total = lengths.reduce((a, b) => a + b, 0);
  return Array.from({ length: N }, (_, i) => {
    let d = (i / N) * total;
    let s = 0;
    while (s < lengths.length - 1 && d > lengths[s]) d -= lengths[s++];
    const f = lengths[s] ? d / lengths[s] : 0;
    return [c[s][0] + (c[s + 1][0] - c[s][0]) * f, c[s][1] + (c[s + 1][1] - c[s][1]) * f];
  });
}

/**
 * How the panel turns into the pentagram when the logo comes on, and back when it goes. The picture closes down to the shape of the floor's ring and sinks into
 * it, and the two comets on the panel's edge are drawn down to become that ring. The shape is read from points laid on the floor (.pentagram-mark), so it
 * matches the floor's perspective exactly. At rest the edge is .signin-pulse and the ring is the pentagram's own.
 */
export function FloorMorph({ on, duration }: { on: boolean; duration: number }) {
  const svg = useRef<SVGSVGElement>(null);
  const was = useRef(false);

  useEffect(() => {
    const el = svg.current;
    const panel = el?.parentElement;
    if (!el || !panel || on === was.current) return;
    was.current = on;
    const pulse = panel.querySelector<HTMLElement>(".signin-pulse");
    const marks = [...panel.querySelectorAll<HTMLElement>(".pentagram-mark")];
    if (!marks.length || window.matchMedia("(prefers-reduced-motion: reduce)").matches || document.documentElement.dataset.motion === "reduce") return;

    const box = panel.getBoundingClientRect();
    const edge = outline(box.width, box.height, pulse && getComputedStyle(pulse).display === "none" ? 1 : CUT);
    const ring: Point[] = marks.map((m) => {
      const r = m.getBoundingClientRect();
      return [r.left - box.left, r.top - box.top];
    });
    // The picture on screen: the last one before the logo, the first one after it.
    const pictures = panel.querySelectorAll<HTMLElement>(".signin-art, .signin-slide:not(.signin-slide-logo)");
    const picture = pictures[on ? pictures.length - 1 : 0];
    let sinking: Animation | undefined;
    if (picture) {
      const xs = ring.map(([x]) => x);
      const ys = ring.map(([, y]) => y);
      const x = (Math.min(...xs) + Math.max(...xs)) / 2 - picture.offsetLeft;
      const y = (Math.min(...ys) + Math.max(...ys)) / 2 - picture.offsetTop;
      const rx = (Math.max(...xs) - Math.min(...xs)) / 2;
      const ry = (Math.max(...ys) - Math.min(...ys)) / 2;
      // Above the logo slide's black ground (and under everything on the floor) for as long as it travels.
      const shared = { scale: "1", zIndex: -15 };
      // Just big enough to show the whole picture, so it starts closing at once.
      const wideX = Math.max(x, picture.offsetWidth - x) * Math.SQRT2;
      const wideY = Math.max(y, picture.offsetHeight - y) * Math.SQRT2;
      const frames = [
        { ...shared, opacity: 1, filter: "brightness(1) saturate(1)", clipPath: `ellipse(${wideX}px ${wideY}px at ${x}px ${y}px)`, offset: 0 },
        { ...shared, opacity: 0.9, filter: "brightness(0.9) saturate(1.2)", clipPath: `ellipse(${rx}px ${ry}px at ${x}px ${y}px)`, offset: 0.7 },
        { ...shared, opacity: 0, filter: "brightness(1.6) saturate(1.6)", clipPath: `ellipse(${rx}px ${ry}px at ${x}px ${y}px)`, offset: 1 },
      ];
      const back = [...frames].reverse().map((f) => ({ ...f, offset: 1 - f.offset }));
      sinking = picture.animate(on ? frames : back, { duration, easing: "cubic-bezier(0.65, 0, 0.35, 1)", fill: "forwards" });
      sinking.onfinish = () => sinking?.cancel();
    }

    if (!pulse) return () => sinking?.cancel();
    // A narrow screen shows no comets at rest, and its panel has square corners: they still light up to make the journey.
    const bare = getComputedStyle(pulse).display === "none";

    // Start the comets about where the ones on the edge are: their heads are at --ang + 178 and + 358 degrees from the top.
    const ang = parseFloat(getComputedStyle(pulse).getPropertyValue("--ang")) || 0;
    const start = (((ang + 178) % 360) / 360) * 100;
    const paths = [...el.querySelectorAll("path")];
    pulse.style.opacity = "0";

    let raf = 0;
    const began = performance.now();
    const tick = (now: number) => {
      const t = Math.min(1, (now - began) / duration);
      const eased = t < 0.5 ? 4 * t * t * t : 1 - (-2 * t + 2) ** 3 / 2;
      const k = on ? eased : 1 - eased;
      const d = `M${edge.map(([x, y], i) => `${(x + (ring[i][0] - x) * k).toFixed(1)} ${(y + (ring[i][1] - y) * k).toFixed(1)}`).join("L")}Z`;
      paths.forEach((p) => {
        p.setAttribute("d", d);
        // Each path's dash is its own length of tail; all end on the same head, and go once round on the way.
        p.style.strokeDashoffset = String(-(start + eased * 100 - parseFloat(p.style.strokeDasharray)));
      });
      // Gone once it has become the ring (which has faded in under it), or once it is back on the edge.
      // On a narrow screen they also come up out of nothing, having nowhere to be seen at rest.
      const lit = bare ? Math.min(1, (on ? t : 1 - t) / 0.2) : 1;
      el.style.opacity = String((t < 0.85 ? 1 : (1 - t) / 0.15) * lit);
      if (!on) pulse.style.opacity = String(t < 0.85 ? 0 : (t - 0.85) / 0.15);
      if (t < 1) raf = requestAnimationFrame(tick);
    };
    raf = requestAnimationFrame(tick);
    return () => {
      sinking?.cancel();
      cancelAnimationFrame(raf);
      el.style.opacity = "0";
      if (!on) pulse.style.opacity = "";
    };
  }, [on, duration]);

  return (
    <svg ref={svg} aria-hidden className="pointer-events-none absolute inset-0 size-full overflow-visible opacity-0 drop-shadow-[0_0_6px_var(--primary)]" fill="none">
      {/* A long faint tail, a shorter brighter one and the head: dash and gap add up to half the way round, so there are two comets. */}
      <path pathLength={100} stroke="var(--primary)" strokeWidth={1.5} style={{ strokeDasharray: "18 32", opacity: 0.35 }} />
      <path pathLength={100} stroke="var(--primary)" strokeWidth={2} style={{ strokeDasharray: "9 41" }} />
      <path pathLength={100} stroke="color-mix(in srgb, var(--primary) 45%, white)" strokeWidth={2.5} strokeLinecap="round" style={{ strokeDasharray: "2 48" }} />
    </svg>
  );
}
