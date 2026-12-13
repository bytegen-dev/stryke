"use client";

import { useCallback, useSyncExternalStore } from "react";

const PREFIX = "stryke:pref:";
const CHANGED = "stryke:pref-changed";
/** Where a choice is kept when the browser refuses storage: it lasts until the page is closed. */
const unsaved = new Map<string, string>();

const read = (key: string): string | null => {
  try {
    return localStorage.getItem(PREFIX + key) ?? unsaved.get(key) ?? null;
  } catch {
    return unsaved.get(key) ?? null;
  }
};

const subscribe = (change: () => void) => {
  window.addEventListener(CHANGED, change);
  window.addEventListener("storage", change);
  return () => {
    window.removeEventListener(CHANGED, change);
    window.removeEventListener("storage", change);
  };
};

/**
 * A filter or sort the person chose, remembered in this browser so a screen opens as it was left. `options` are the values it may take: anything else that was saved (an
 * option since removed, or edited by hand) gives `initial`. Without `options` any saved text is taken, for lists only known from data.
 */
export function useRemembered<T extends string>(key: string, initial: T, options?: readonly T[]): [T, (value: T) => void] {
  const saved = useSyncExternalStore(subscribe, () => read(key), () => null);
  const value = saved !== null && (!options || (options as readonly string[]).includes(saved)) ? (saved as T) : initial;
  const set = useCallback(
    (next: T) => {
      unsaved.set(key, next);
      try {
        localStorage.setItem(PREFIX + key, next);
      } catch {
        /* kept for this visit only */
      }
      window.dispatchEvent(new Event(CHANGED));
    },
    [key],
  );
  return [value, set];
}
