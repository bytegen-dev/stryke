"use client";

import { createContext, useCallback, useContext, useMemo, useState } from "react";
import type { WalletOption, WalletSigner } from "@/lib/wallet/standard.ts";

interface Ctx {
  /** The wallet connected by choice from this browser, which real trades and transfers sign with. */
  signer: WalletSigner | null;
  /** The wallet paper trading signs with: one connected by choice, otherwise the signed-in person's own Replay wallet (Privy's), if they signed in that way. It signs on the test network only, so it is not offered to real trades. */
  paperSigner: WalletSigner | null;
  /** Whether the signer is the person's Replay wallet. */
  isReplayWallet: boolean;
  /** Whether the person has a Replay wallet to sign with, as they signed in with email or Google. */
  hasReplayWallet: boolean;
  /** Connect a wallet option for signing and store the signer. */
  connect: (option: WalletOption) => Promise<void>;
  /** Drop a wallet connected by choice: signing goes back to the Replay wallet where there is one. */
  disconnect: () => void;
  /** For the Privy bridge: the Replay wallet as a signer (null when there is none). */
  setReplayWallet: (signer: WalletSigner | null) => void;
}

const SigningWalletContext = createContext<Ctx>({ signer: null, paperSigner: null, isReplayWallet: false, hasReplayWallet: false, connect: async () => {}, disconnect: () => {}, setReplayWallet: () => {} });
export const useSigningWallet = () => useContext(SigningWalletContext);

/**
 * Holds the wallet that signs transactions (transfers, trades and paper trades). A wallet the visitor connects from their browser is kept connected so the page can ask it to
 * sign and send; the visitor chooses it from those `useWallets` lists. Someone who signed in with email or Google has a Replay wallet (Privy's embedded one) and signs with
 * it without connecting anything, until they choose another.
 */
export function SigningWalletProvider({ children }: { children: React.ReactNode }) {
  const [chosen, setChosen] = useState<WalletSigner | null>(null);
  const [replay, setReplay] = useState<WalletSigner | null>(null);

  const connect = useCallback(async (option: WalletOption) => {
    const s = await option.connectSigner();
    setChosen(s);
  }, []);

  const disconnect = useCallback(() => setChosen(null), []);
  const setReplayWallet = useCallback((s: WalletSigner | null) => setReplay((prev) => (prev?.address === s?.address ? (s ? prev : null) : s)), []);

  const value = useMemo<Ctx>(
    () => ({ signer: chosen, paperSigner: chosen ?? replay, isReplayWallet: !chosen && !!replay, hasReplayWallet: !!replay, connect, disconnect, setReplayWallet }),
    [chosen, replay, connect, disconnect, setReplayWallet],
  );
  return <SigningWalletContext.Provider value={value}>{children}</SigningWalletContext.Provider>;
}
