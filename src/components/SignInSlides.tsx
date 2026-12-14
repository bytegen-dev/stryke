"use client";

import { useEffect, useRef, useState, useSyncExternalStore } from "react";

/** The further pictures of an accent that has more than one, shown in turn after the one in .signin-art. To add one, put it in public/signin and name it here. */
const MORE: Record<string, string[]> = {
  mint: ["/signin/mint-6.jpg", "/signin/mint-2.jpg"],
  amber: ["/signin/amber-2.jpg"],
  pink: ["/signin/pink-2.jpg"],
  red: ["/signin/red-2.jpg"],
  ice: ["/signin/ice-2.jpg"],
  sky: ["/signin/sky-2.jpg"],
};
const EVERY = 8_000;

/** The accent can be changed on this very screen; mint is the one with no attribute. */
const onAccent = (change: () => void) => {
  const watch = new MutationObserver(change);
  watch.observe(document.documentElement, { attributes: true, attributeFilter: ["data-accent"] });
  return () => watch.disconnect();
};
const accentNow = () => document.documentElement.dataset.accent ?? "mint";

export function SignInSlides() {
  const accent = useSyncExternalStore(onAccent, accentNow, () => "mint");
  // Keyed, so a newly chosen accent starts from its own first picture.
  return <Slides key={accent} more={MORE[accent]} />;
}

/** Fades an accent's sign-in pictures in and out, and a click on the panel goes to the next. With motion reduced, only a click changes it. */
function Slides({ more }: { more?: string[] }) {
  const [at, setAt] = useState(0);
  const marker = useRef<HTMLSpanElement>(null);
  useEffect(() => {
    const panel = marker.current?.parentElement;
    if (!panel || !more) return;
    const still = window.matchMedia("(prefers-reduced-motion: reduce)").matches || document.documentElement.dataset.motion === "reduce";
    const next = () => setAt((n) => n + 1);
    let timer = still ? undefined : window.setInterval(next, EVERY);
    const click = () => {
      next();
      // A picture just chosen gets its full turn.
      if (timer !== undefined) {
        window.clearInterval(timer);
        timer = window.setInterval(next, EVERY);
      }
    };
    panel.style.cursor = "pointer";
    panel.addEventListener("click", click);
    return () => {
      window.clearInterval(timer);
      panel.removeEventListener("click", click);
      panel.style.cursor = "";
    };
  }, [more]);
  // Turn 0 is the picture underneath: every one here is faded out then.
  const turn = more ? at % (more.length + 1) : 0;
  return (
    <>
      <span ref={marker} hidden />
      {more?.map((src, i) => <span key={src} aria-hidden data-on={turn === i + 1 || undefined} className="signin-slide pointer-events-none" style={{ backgroundImage: `url(${src})` }} />)}
    </>
  );
}
