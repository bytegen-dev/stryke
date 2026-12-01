"use client";

import { useCallback, useEffect, useRef } from "react";
import { ScrambleText } from "@/components/kit/ScrambleText";
import { motionReduced } from "@/lib/settings.ts";

/** How long each word stays before the other one pushes it away: the first for five seconds, the second for thirty. */
const STAY_MS = [5_000, 30_000] as const;
/** How long the push takes. */
const SWIPE_MS = 900;
/** How far out of the cell a word rests: a whole cell and the room at its sides, so no edge of it shows. */
const AWAY = "calc(100% + 0.4em)";
/** A spring: the incoming word goes a little past its place and settles back. */
const ELASTIC = "cubic-bezier(0.34, 1.4, 0.64, 1)";

/**
 * A heading with two words that take turns. `first` is there when the page opens (scrambling in like any heading) and stays for five seconds; then `second` slides in
 * from the right, springing a little past its place, and pushes `first` out to the left. `second` stays for thirty seconds, and `first` pushes it away the same way. That goes
 * on for as long as the page is open. Pressing the heading makes the switch at once (the word that arrives then stays its usual time). Both words sit in one cell, so the
 * box does not change size and nothing around it moves; the cell clips what is outside it, with a little room at the sides for the spring, and its edges fade, so a word dissolves as it slides in or out instead of being cut off. Screen readers get `first`.
 */
export function SwipingTitle({ first, second }: { first: string; second: string }) {
  const firstWord = useRef<HTMLSpanElement>(null);
  const secondWord = useRef<HTMLSpanElement>(null);
  const showing = useRef(0);
  const moving = useRef(false);
  const timer = useRef<ReturnType<typeof setTimeout> | undefined>(undefined);
  const settle = useRef<ReturnType<typeof setTimeout> | undefined>(undefined);
  // The swap schedules the next one, so it reaches itself through a ref.
  const again = useRef<() => void>(() => {});

  const swap = useCallback(() => {
    const from = showing.current;
    const to = 1 - from;
    const words = [firstWord.current, secondWord.current];
    const out = words[from];
    const into = words[to];
    if (!out || !into || moving.current) return;
    showing.current = to;
    clearTimeout(timer.current);
    // The next push comes after this one has finished and the word has stayed its time.
    timer.current = setTimeout(() => again.current(), STAY_MS[to] + SWIPE_MS);
    if (motionReduced()) {
      out.style.transform = `translateX(calc(-1 * ${AWAY}))`;
      into.style.transform = "translateX(0)";
      return;
    }
    moving.current = true;
    const options = { duration: SWIPE_MS, easing: ELASTIC, fill: "forwards" as const };
    for (const el of [out, into]) el.getAnimations().forEach((a) => a.cancel());
    out.animate([{ transform: "translateX(0)" }, { transform: `translateX(calc(-1 * ${AWAY}))` }], options);
    into.animate([{ transform: `translateX(${AWAY})` }, { transform: "translateX(0)" }], options);
    settle.current = setTimeout(() => (moving.current = false), SWIPE_MS);
  }, []);

  useEffect(() => {
    again.current = swap;
    timer.current = setTimeout(swap, STAY_MS[0]);
    return () => {
      clearTimeout(timer.current);
      clearTimeout(settle.current);
      moving.current = false;
    };
  }, [swap]);

  // Each word is as wide as the cell, so a push of a whole word is a push of the whole cell, whichever word is wider.
  const cell = "col-start-1 row-start-1 whitespace-nowrap will-change-transform";
  return (
    <button type="button" onClick={swap} className="-mx-[0.35em] -my-[0.1em] inline-grid cursor-pointer overflow-hidden px-[0.35em] py-[0.1em] text-left align-bottom [-webkit-mask-image:linear-gradient(to_right,transparent,#000_0.35em,#000_calc(100%_-_0.35em),transparent)] [mask-image:linear-gradient(to_right,transparent,#000_0.35em,#000_calc(100%_-_0.35em),transparent)]">
      <span className="sr-only">{first}</span>
      <span ref={firstWord} aria-hidden className={cell}>
        <ScrambleText text={first} />
      </span>
      <span ref={secondWord} aria-hidden className={cell} style={{ transform: `translateX(${AWAY})` }}>
        {second}
      </span>
    </button>
  );
}
