"use client";

import { useEffect, useId, useLayoutEffect, useRef, useState } from "react";

/** How long one word takes to turn into the other. */
const MORPH = 1200;

/**
 * The panel's headline, whose opening words morph into others while the logo is up ("Meet your CoTrader" becomes "Summon your CoTrader"). What the two share is
 * left alone. At rest there is one word on the line, at its own width. Only while it changes are both drawn, in one slot that grows or shrinks between them:
 * each is blurred and the blur is cut off hard (the SVG filter), so their shapes run together like liquid and set as the new word.
 */
export function MorphHeadline({ from, to }: { from: string; to: string }) {
  const ref = useRef<HTMLSpanElement>(null);
  const goo = useId().replace(/:/g, "");
  // Where the logo is, and the word that has finished forming. While they differ, the morph is running.
  const [up, setUp] = useState(false);
  const [settled, setSettled] = useState(false);
  let same = 0;
  while (same < Math.min(from.length, to.length) && from[from.length - 1 - same] === to[to.length - 1 - same]) same++;
  // Break at a space, so a word is never split in two.
  const tail = from.slice(from.length - same);
  const space = tail.indexOf(" ");
  const rest = space < 0 ? "" : tail.slice(space);
  const first = from.slice(0, from.length - rest.length);
  const second = to.slice(0, to.length - rest.length);
  const morphing = up !== settled;

  // The panel says when the logo is up (data-logo, set by SignInSlides).
  useEffect(() => {
    const panel = ref.current?.closest("aside");
    if (!panel) return;
    const watch = new MutationObserver(() => setUp(panel.hasAttribute("data-logo")));
    watch.observe(panel, { attributeFilter: ["data-logo"] });
    return () => watch.disconnect();
  }, []);

  useLayoutEffect(() => {
    const slot = ref.current;
    if (!slot || !morphing) return;
    const [out, into] = slot.querySelectorAll<HTMLElement>("span");
    const widths = [out.offsetWidth, into.offsetWidth];
    const still = window.matchMedia("(prefers-reduced-motion: reduce)").matches || document.documentElement.dataset.motion === "reduce";
    // Each word is squeezed or stretched to the slot as it is at that moment, so neither ever reaches what follows.
    const shape = (word: HTMLElement, share: number, fit: number) => {
      word.style.transform = `scaleX(${fit})`;
      word.style.opacity = String(share ** 0.4);
      word.style.filter = `blur(${Math.min(8 / Math.max(share, 0.001) - 8, 24)}px)`;
    };
    let raf = 0;
    let began = 0;
    const draw = (t: number) => {
      const eased = t < 0.5 ? 4 * t * t * t : 1 - (-2 * t + 2) ** 3 / 2;
      const width = widths[0] + (widths[1] - widths[0]) * eased;
      shape(out, 1 - eased, width / widths[0]);
      shape(into, eased, width / widths[1]);
      slot.style.width = `${width}px`;
    };
    draw(0);
    const tick = (now: number) => {
      began ||= now;
      const t = still ? 1 : Math.min(1, (now - began) / MORPH);
      draw(t);
      if (t < 1) raf = requestAnimationFrame(tick);
      else setSettled(up);
    };
    raf = requestAnimationFrame(tick);
    return () => {
      cancelAnimationFrame(raf);
      slot.style.width = "";
      [out, into].forEach((word) => word.removeAttribute("style"));
    };
  }, [up, morphing]);

  return (
    <>
      <svg aria-hidden className="absolute size-0">
        <filter id={goo}>
          <feColorMatrix in="SourceGraphic" type="matrix" values="1 0 0 0 0 0 1 0 0 0 0 0 1 0 0 0 0 0 255 -110" />
        </filter>
      </svg>
      <span ref={ref} className="inline-grid grid-cols-[100%] justify-items-center whitespace-nowrap align-baseline [&>span]:[grid-area:1/1]" style={morphing ? { filter: `url(#${goo})` } : undefined}>
        <span key={settled ? "second" : "first"}>{settled ? second : first}</span>
        {morphing && <span key={up ? "second" : "first"}>{up ? second : first}</span>}
      </span>
      {rest}
    </>
  );
}
