"use client";

import { useEffect } from "react";

/** How many things are holding the page still at the moment (a menu and a dialog can be open together). The page is let go only when the last one lets go. */
let holders = 0;

/**
 * Keeps the page behind from scrolling while `active` (a menu or dialog is open over it). The scrolling that is left is the menu's or dialog's own. The scroll position
 * is untouched, so the page is where it was when it is let go.
 */
export function useScrollLock(active: boolean): void {
  useEffect(() => {
    if (!active) return;
    holders += 1;
    const root = document.documentElement;
    if (holders === 1) root.style.overflow = "hidden";
    return () => {
      holders -= 1;
      if (holders === 0) root.style.overflow = "";
    };
  }, [active]);
}
