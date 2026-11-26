"use client";

import { useEffect, useLayoutEffect, useRef, useState } from "react";
import { motionReduced } from "@/lib/settings.ts";

const DIGITS = "0123456789";
const LETTERS = "ABCDEFGHIJKLMNOPQRSTUVWXYZ";

/** A random character of the same kind as `ch`, so letters flicker through letters and digits through digits. */
function scramble(ch: string): string {
  if (/[0-9]/.test(ch)) return DIGITS[Math.floor(Math.random() * DIGITS.length)];
  const r = LETTERS[Math.floor(Math.random() * LETTERS.length)];
  return ch === ch.toLowerCase() ? r.toLowerCase() : r;
}

/**
 * A heading that scrambles when the page opens: every letter flickers through random ones, then locks in from left to right (about half a second), as Replay's
 * headings do (its RollText). The text is plain on the server and to anyone who prefers reduced motion, and the box keeps its final width while it rolls, so
 * nothing around it moves. Screen readers always get the real text.
 */
export function ScrambleText({ text, className }: { text: string; className?: string }) {
  const [shown, setShown] = useState<string | null>(null);
  const box = useRef<HTMLSpanElement>(null);

  // The box keeps the width of the real text as a minimum while random letters are shown, so nothing around it moves. Set directly on the element, not as state.
  useLayoutEffect(() => {
    const el = box.current;
    if (!el) return;
    el.style.minWidth = "";
    el.style.minWidth = `${el.getBoundingClientRect().width}px`;
  }, [text]);

  useEffect(() => {
    if (motionReduced()) return;
    const start = performance.now();
    const id = setInterval(() => {
      const t = performance.now() - start;
      let done = true;
      const out = [...text].map((ch, i) => {
        if (!/[0-9A-Za-z]/.test(ch) || t >= 130 + i * 38) return ch;
        done = false;
        return scramble(ch);
      });
      setShown(done ? null : out.join(""));
      if (done) clearInterval(id);
    }, 45);
    return () => clearInterval(id);
  }, [text]);

  return (
    <span ref={box} className={className} style={{ display: "inline-block" }}>
      <span className="sr-only">{text}</span>
      <span aria-hidden>{shown ?? text}</span>
    </span>
  );
}
