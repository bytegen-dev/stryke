"use client";

import { useCallback, useSyncExternalStore } from "react";
import { DEFAULT_PROVIDER, parseProvider, type PerpProvider } from "@/lib/perps/providers.ts";

const KEY = "stryke:perp-provider";
const CHANGED = "stryke:perp-provider-changed";

const read = (): PerpProvider | null => {
  try {
    return parseProvider(localStorage.getItem(KEY));
  } catch {
    return null;
  }
};

/**
 * The perps provider the person trades from, kept on this device. `chosen` is false until they pick one themselves (the default is shown meanwhile), so the guide can ask
 * once. Every screen using it follows a change at once.
 */
export function usePerpProvider() {
  // Read straight from storage on the client (and as "nothing chosen" while rendering on the server), so a component that mounts later, such as the settings dialog, starts
  // from the provider really in use and not from the default.
  const stored = useSyncExternalStore(
    (cb) => {
      window.addEventListener(CHANGED, cb);
      window.addEventListener("storage", cb);
      return () => {
        window.removeEventListener(CHANGED, cb);
        window.removeEventListener("storage", cb);
      };
    },
    read,
    () => null,
  );
  const choose = useCallback((p: PerpProvider) => {
    try {
      localStorage.setItem(KEY, p);
    } catch {
      /* not remembered */
    }
    window.dispatchEvent(new Event(CHANGED));
  }, []);
  return { provider: stored ?? DEFAULT_PROVIDER, chosen: stored !== null, choose };
}
