"use client";

import { useCallback, useEffect, useMemo, useState } from "react";
import { useSigningWallet } from "@/components/SigningWalletProvider";
import { REPLAY_WALLET_NAME } from "@/lib/watch/name.ts";
import type { WalletSigner } from "@/lib/wallet/standard.ts";

const KEY = "stryke:jup-wallet";
const CHANGED = "stryke:jup-wallet-changed";

const read = (): string | null => {
  try {
    return localStorage.getItem(KEY);
  } catch {
    return null;
  }
};

/**
 * The Solana wallet Jupiter perps are traded from: the one the person chose in Perps settings (kept on this device), or the one in use for the app when none is chosen or
 * the chosen one isn't connected any more. `options` is every Solana wallet that can sign now, named as the Account screen names them.
 */
export function useJupiterWallet() {
  const { signer: connected, replayAddress, otherSigners, signerFor, liveSigner } = useSigningWallet();
  const [stored, setStored] = useState<string | null>(null);
  useEffect(() => {
    const sync = () => setStored(read());
    const first = setTimeout(sync, 0);
    window.addEventListener(CHANGED, sync);
    window.addEventListener("storage", sync);
    return () => {
      clearTimeout(first);
      window.removeEventListener(CHANGED, sync);
      window.removeEventListener("storage", sync);
    };
  }, []);
  const options = useMemo(() => {
    const seen = new Set<string>();
    const list: { address: string; name: string }[] = [];
    const add = (s: WalletSigner | null, name: string) => {
      if (s && !seen.has(s.address)) {
        seen.add(s.address);
        list.push({ address: s.address, name });
      }
    };
    if (replayAddress) add(signerFor(replayAddress), REPLAY_WALLET_NAME);
    add(connected, "My wallet");
    otherSigners.forEach((s, i) => add(s, `My wallet ${i + 2}`));
    return list;
  }, [connected, replayAddress, otherSigners, signerFor]);
  const address = options.find((o) => o.address === stored)?.address ?? liveSigner?.address ?? options[0]?.address ?? null;
  const signer = address ? (signerFor(address) ?? liveSigner) : liveSigner;
  const choose = useCallback((a: string) => {
    try {
      localStorage.setItem(KEY, a);
    } catch {
      /* not remembered */
    }
    window.dispatchEvent(new Event(CHANGED));
  }, []);
  return { address, signer, options, choose };
}
