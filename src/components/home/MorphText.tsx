"use client";

import { useEffect, useLayoutEffect, useRef, useState } from "react";
import { motionReduced } from "@/lib/settings.ts";
import { cn } from "@/lib/utils";

const HOLD_MS = 8000;

/** The words that differ, one rolling up as the other comes up from below. The room taken follows the one showing, so what stays glides into place. */
function Roll({ words, at, side }: { words: [string, string]; at: number; /** Which edge is held, the one against the words that stay. */ side: "left" | "right" }) {
  const refs = useRef<(HTMLSpanElement | null)[]>([]);
  const [widths, setWidths] = useState<number[]>([]);
  useLayoutEffect(() => {
    const measure = () => setWidths(refs.current.map((el) => el?.offsetWidth ?? 0));
    measure();
    // The heading's font can arrive after the first measure, and its size changes with the screen's.
    const watch = new ResizeObserver(measure);
    refs.current.forEach((el) => el && watch.observe(el));
    return () => watch.disconnect();
  }, []);
  return (
    <span aria-hidden className="relative inline-block overflow-y-clip whitespace-pre align-bottom transition-[width] duration-500 ease-[cubic-bezier(0.16,1,0.3,1)] motion-reduce:transition-none" style={{ width: widths[at] }}>
      {"​"}
      {words.map((w, i) => (
        <span key={i} ref={(el) => void (refs.current[i] = el)} className={cn("absolute top-0 w-max transition-[translate,opacity] duration-500 ease-[cubic-bezier(0.16,1,0.3,1)] motion-reduce:transition-none", side === "left" ? "left-0" : "right-0", i === at ? "translate-y-0 opacity-100" : i === 0 ? "-translate-y-full opacity-0" : "translate-y-full opacity-0")}>
          {w}
        </span>
      ))}
    </span>
  );
}

/**
 * One line that turns from one set of words into the other and back, by itself now and then and at once when clicked. Only what differs moves: `keep` (a name, say) stays
 * put, with the words before and after it changing around it. With motion reduced it changes only when clicked.
 */
export function MorphText({ words, keep }: { words: [string, string]; keep: string }) {
  const [at, setAt] = useState(0);
  // Each change starts the wait again, so a click is not undone a moment later.
  useEffect(() => {
    const t = setTimeout(() => !motionReduced() && setAt((n) => 1 - n), HOLD_MS);
    return () => clearTimeout(t);
  }, [at]);
  const cut = (w: string) => {
    const i = w.indexOf(keep);
    return i < 0 ? [w, ""] : [w.slice(0, i), w.slice(i + keep.length)];
  };
  const [a, b] = [cut(words[0]), cut(words[1])];
  return (
    <span className="cursor-pointer select-none" onClick={() => setAt((n) => 1 - n)}>
      <span className="sr-only">{words[0]}</span>
      {a[0] === b[0] ? <span aria-hidden>{a[0]}</span> : <Roll words={[a[0], b[0]]} at={at} side="right" />}
      <span aria-hidden>{keep}</span>
      {a[1] === b[1] ? <span aria-hidden>{a[1]}</span> : <Roll words={[a[1], b[1]]} at={at} side="left" />}
    </span>
  );
}
