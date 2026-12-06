"use client";

import { useSyncExternalStore } from "react";
import { MAX_CUSTOM, readCustom, type Preset } from "@/lib/rules/presets.ts";

/** The person's own presets, one list per key, kept in this browser. */
const lists = new Map<string, Preset<unknown>[]>();
const listeners = new Set<() => void>();
const EMPTY: Preset<unknown>[] = [];

function load(key: string, clean: (rules: unknown) => unknown): Preset<unknown>[] {
  const known = lists.get(key);
  if (known) return known;
  let list: Preset<unknown>[] = EMPTY;
  if (typeof window !== "undefined") {
    try {
      list = readCustom(localStorage.getItem(key), clean);
    } catch {
      /* none kept */
    }
    lists.set(key, list);
  }
  return list;
}

/** Keeps the list (the most there may be) and tells every screen showing it. */
export function setCustomPresets<R>(key: string, list: Preset<R>[]): void {
  const next = list.slice(0, MAX_CUSTOM) as Preset<unknown>[];
  lists.set(key, next);
  try {
    localStorage.setItem(key, JSON.stringify(next));
  } catch {
    /* kept for this visit only */
  }
  listeners.forEach((l) => l());
}

export function useCustomPresets<R>(key: string, clean: (rules: unknown) => R): Preset<R>[] {
  return useSyncExternalStore(
    (cb) => {
      listeners.add(cb);
      return () => listeners.delete(cb);
    },
    () => load(key, clean),
    () => EMPTY,
  ) as Preset<R>[];
}
