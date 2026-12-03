import { useSyncExternalStore } from "react";

const KEY = "replay.unsavedKeys";
const EVENT = "replay:unsaved-keys";
const NONE: string[] = [];
let cache: { raw: string | null; list: string[] } = { raw: null, list: NONE };

function read(): string[] {
  try {
    const raw = localStorage.getItem(KEY);
    if (raw === cache.raw) return cache.list;
    const parsed: unknown = raw ? JSON.parse(raw) : [];
    const list = Array.isArray(parsed) ? parsed.filter((a): a is string => typeof a === "string") : NONE;
    cache = { raw, list: list.length ? list : NONE };
    return cache.list;
  } catch {
    return NONE;
  }
}

function write(list: string[]): void {
  try {
    localStorage.setItem(KEY, JSON.stringify(list));
    window.dispatchEvent(new Event(EVENT));
  } catch {
    // Storage can be blocked; the reminder then lasts only while the dialog is open.
  }
}

/** Notes that a wallet was made here and its private key has not been saved yet, so the Account screen keeps asking until it is. */
export function markKeyUnsaved(address: string): void {
  const list = read();
  if (!list.includes(address)) write([...list, address]);
}

/** Notes that the person has saved a wallet's private key. */
export function markKeySaved(address: string): void {
  const list = read();
  if (list.includes(address)) write(list.filter((a) => a !== address));
}

/** The wallets made in this browser whose private key the person has not said they saved. */
export function useUnsavedKeys(): string[] {
  return useSyncExternalStore(
    (cb) => {
      window.addEventListener(EVENT, cb);
      window.addEventListener("storage", cb);
      return () => {
        window.removeEventListener(EVENT, cb);
        window.removeEventListener("storage", cb);
      };
    },
    read,
    () => NONE,
  );
}
