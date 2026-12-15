"use client";

import { useSyncExternalStore } from "react";

/**
 * Demo mode: a view of the app on the signed-in person's demo account (Solana's test network) instead of their live wallets. It is kept in this browser.
 * demo.stryke.markets is the same app with it on.
 */
const KEY = "stryke:demo";
const CHANGED = "stryke:demo-changed";
const LIVE_APP = "https://app.stryke.markets";
const onDemoHost = () => window.location.hostname.startsWith("demo.");

export function demoOn(): boolean {
  if (typeof window === "undefined") return false;
  try {
    return onDemoHost() || localStorage.getItem(KEY) === "1";
  } catch {
    return onDemoHost();
  }
}

export function setDemo(on: boolean) {
  if (!on && onDemoHost()) return window.location.assign(LIVE_APP);
  try {
    if (on) localStorage.setItem(KEY, "1");
    else localStorage.removeItem(KEY);
  } catch {}
  window.dispatchEvent(new Event(CHANGED));
}

export const ASK_DEMO = "stryke:demo-ask";
/** Turns demo mode on or off once the person has said yes (DemoConfirm asks). */
export const askDemo = (on: boolean) => window.dispatchEvent(new CustomEvent(ASK_DEMO, { detail: on }));

const subscribe = (changed: () => void) => {
  window.addEventListener(CHANGED, changed);
  window.addEventListener("storage", changed);
  return () => {
    window.removeEventListener(CHANGED, changed);
    window.removeEventListener("storage", changed);
  };
};

/** Null until the browser has said which it is (the server cannot know). */
export const useDemoMode = (): boolean | null => useSyncExternalStore<boolean | null>(subscribe, demoOn, () => null);
