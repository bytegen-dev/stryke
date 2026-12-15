"use client";

import { useEffect, useState } from "react";
import { motionReduced } from "@/lib/settings.ts";
import { cn } from "@/lib/utils";

const HOLD_MS = 8000;

/** One line that melts from one set of words into the other and back, by itself now and then and at once when clicked. It keeps the room of the longer one, so nothing around it moves; with motion reduced it stays on the first. */
export function MorphText({ words }: { words: [string, string] }) {
  const [at, setAt] = useState(0);
  // Each change starts the wait again, so a click is not undone a moment later.
  useEffect(() => {
    const t = setTimeout(() => !motionReduced() && setAt((n) => 1 - n), HOLD_MS);
    return () => clearTimeout(t);
  }, [at]);
  return (
    <span className="grid cursor-pointer justify-items-center select-none" onClick={() => setAt((n) => 1 - n)}>
      <span className="sr-only">{words[0]}</span>
      {words.map((w, i) => (
        <span key={w} aria-hidden className={cn("col-start-1 row-start-1 transition-[opacity,filter,scale,letter-spacing] duration-1000 ease-in-out", i === at ? "opacity-100 blur-none" : "scale-95 tracking-wide opacity-0 blur-md")}>
          {w}
        </span>
      ))}
    </span>
  );
}
