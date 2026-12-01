"use client";

import { useEffect } from "react";

/** How many things are holding the page still at the moment (a menu and a dialog can be open together). The page is let go only when the last one lets go. */
let holders = 0;

/**
 * Keeps the page behind from scrolling while `active` (a menu or dialog is open over it). The scrolling that is left is the menu's or dialog's own. The scroll position
 * is untouched, so the page is where it was when it is let go. The page's own scrollbar and its gutter are also hidden, so the dimmed backdrop of the menu reaches the
 * edge of the screen instead of leaving the scrollbar track sitting on top of it.
 */
export function useScrollLock(active: boolean): void {
  useEffect(() => {
    if (!active) return;
    holders += 1;
    const root = document.documentElement;
    const body = document.body;
    if (holders === 1) {
      root.style.overflow = "hidden";
      // `scrollbar-gutter: stable` (in globals.css) reserves a gutter even when nothing scrolls. Releasing it while
      // the page is locked makes the backdrop cover the whole width, with no empty strip on the right.
      root.style.scrollbarGutter = "auto";
      body.style.overflow = "hidden";
    }
    return () => {
      holders -= 1;
      if (holders === 0) {
        root.style.overflow = "";
        root.style.scrollbarGutter = "";
        body.style.overflow = "";
      }
    };
  }, [active]);
}
