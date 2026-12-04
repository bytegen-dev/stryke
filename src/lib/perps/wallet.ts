import { useCallback, useSyncExternalStore } from "react";

/** Which EVM wallet's paper perps are shown, kept in this browser. Each wallet has its own paper perps account. */
const KEY = "stryke.perpsWallet";
const EVENT = "stryke:perps-wallet";

function read(): string | null {
  try {
    return localStorage.getItem(KEY);
  } catch {
    return null;
  }
}

/** The wallet chosen, if it is still one of the person's, otherwise their first EVM wallet, or null when they have none. */
export function pickPerpsWallet(stored: string | null, wallets: string[]): string | null {
  if (stored) {
    const same = wallets.find((w) => w.toLowerCase() === stored.toLowerCase());
    if (same) return same;
  }
  return wallets[0] ?? null;
}

/** The EVM wallet paper perps are traded with, from the person's EVM wallets, and a way to choose another. Every screen that shows paper perps follows the same choice. */
export function usePerpsWallet(wallets: string[]): [string | null, (wallet: string) => void] {
  const stored = useSyncExternalStore(
    (cb) => {
      window.addEventListener(EVENT, cb);
      window.addEventListener("storage", cb);
      return () => {
        window.removeEventListener(EVENT, cb);
        window.removeEventListener("storage", cb);
      };
    },
    read,
    () => null,
  );
  const choose = useCallback((wallet: string) => {
    try {
      localStorage.setItem(KEY, wallet);
    } catch {
      /* storage blocked: the choice lasts until the page is left */
    }
    window.dispatchEvent(new Event(EVENT));
  }, []);
  return [pickPerpsWallet(stored, wallets), choose];
}
