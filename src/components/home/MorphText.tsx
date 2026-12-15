"use client";

import { useEffect, useLayoutEffect, useRef, useState } from "react";
import { motionReduced } from "@/lib/settings.ts";
import { cn } from "@/lib/utils";

const HOLD_MS = 8000;

/** A few words that, when they change, roll up and away while the new ones come up from below. The room taken follows the words showing, so what stays glides into place. */
function Roll({ text, side }: { text: string; /** Which edge is held, the one against the words beside it. */ side: "left" | "right" }) {
  const [shown, setShown] = useState<{ now: string; before: string | null; n: number }>({ now: text, before: null, n: 0 });
  if (shown.now !== text) setShown({ now: text, before: shown.now, n: shown.n + 1 });
  const ref = useRef<HTMLSpanElement>(null);
  const [width, setWidth] = useState<number>();
  useLayoutEffect(() => {
    const el = ref.current;
    if (!el) return;
    const measure = () => setWidth(el.offsetWidth);
    measure();
    // The heading's font can arrive after the first measure, and its size changes with the screen's.
    const watch = new ResizeObserver(measure);
    watch.observe(el);
    return () => watch.disconnect();
  }, [shown.n]);
  const at = cn("absolute top-0 w-max", side === "left" ? "left-0" : "right-0");
  return (
    <span aria-hidden className="relative inline-block overflow-y-clip whitespace-pre align-bottom transition-[width] duration-500 ease-[cubic-bezier(0.16,1,0.3,1)] motion-reduce:transition-none" style={{ width }}>
      {"​"}
      {/* The old words are unseen but for their animation, and gone when it ends: the two can never be left on top of each other. */}
      {shown.before !== null && (
        <span key={shown.n - 1} className={cn(at, "roll-out opacity-0")} onAnimationEnd={() => setShown((s) => ({ ...s, before: null }))}>
          {shown.before}
        </span>
      )}
      <span key={shown.n} ref={ref} className={cn(at, shown.n > 0 && "roll-in")}>
        {shown.now}
      </span>
    </span>
  );
}

/**
 * One line that turns from one set of words into the other and back, by itself now and then and at once when clicked. Only what differs moves: `name` rolls when it is
 * another's, and the words around it when the line turns. With motion reduced it changes only when clicked, without rolling.
 */
export function MorphText({ words, name }: { words: [string, string]; name: string }) {
  const [at, setAt] = useState(0);
  // Each change starts the wait again, so a click is not undone a moment later.
  useEffect(() => {
    const t = setTimeout(() => !motionReduced() && setAt((n) => 1 - n), HOLD_MS);
    return () => clearTimeout(t);
  }, [at, name]);
  const i = words[at].indexOf(name);
  const [before, after] = i < 0 ? [words[at], ""] : [words[at].slice(0, i), words[at].slice(i + name.length)];
  return (
    <span className="cursor-pointer select-none" onClick={() => setAt((n) => 1 - n)}>
      <span className="sr-only">{words[0]}</span>
      <Roll text={before} side="right" />
      <Roll text={i < 0 ? "" : name} side="left" />
      <Roll text={after} side="left" />
    </span>
  );
}
