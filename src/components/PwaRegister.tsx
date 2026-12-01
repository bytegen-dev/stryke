"use client";

import { useEffect } from "react";

/** Registers the service worker, which is what lets the app show push notifications when it is closed. Draws nothing. */
export function PwaRegister() {
  useEffect(() => {
    if ("serviceWorker" in navigator) navigator.serviceWorker.register("/sw.js").catch(() => {});
  }, []);
  return null;
}
