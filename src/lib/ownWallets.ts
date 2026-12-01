import { useSyncExternalStore } from "react";

const KEY = "replay.ownWallets";
const EVENT = "replay:own-wallets";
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

/** Remembers, in this browser, a wallet the person proved they control by signing with it, so it is shown as theirs after a reload too. */
export function rememberOwnWallet(address: string): void {
  try {
    const list = read();
    if (list.includes(address)) return;
    localStorage.setItem(KEY, JSON.stringify([...list, address]));
    window.dispatchEvent(new Event(EVENT));
  } catch {
    // Storage can be blocked; the wallet is then shown as theirs only while it stays connected.
  }
}

/** The wallets this browser has proved are the person's own. */
export function useOwnWallets(): string[] {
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
