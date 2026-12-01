"use client";

import { useEffect, useRef, useState } from "react";
import { watchWallets, type WalletOption } from "@/lib/wallet/standard.ts";

/** The Solana wallets installed in this browser. They announce themselves as they load, and some a moment late, so they are looked for again shortly. `refresh` looks now. */
export function useWallets(): { wallets: WalletOption[]; refresh: () => void } {
  const [wallets, setWallets] = useState<WalletOption[]>([]);
  const finder = useRef<ReturnType<typeof watchWallets> | null>(null);
  useEffect(() => {
    const w = watchWallets(window, (list) => setWallets((prev) => (prev.length === list.length && prev.every((x, i) => x.id === list[i].id) ? prev : list)));
    finder.current = w;
    const timers = [600, 2000].map((ms) => setTimeout(w.refresh, ms));
    return () => {
      timers.forEach(clearTimeout);
      w.stop();
    };
  }, []);
  return { wallets, refresh: () => finder.current?.refresh() };
}
