"use client";

import { createContext, useCallback, useContext, useMemo, useState } from "react";
import type { WalletOption, WalletSigner } from "@/lib/wallet/standard.ts";

interface Ctx {
  /** The wallet currently connected for signing, if any. */
  signer: WalletSigner | null;
  /** Connect a wallet option for signing and store the signer. */
  connect: (option: WalletOption) => Promise<void>;
  /** Drop the stored signer. */
  disconnect: () => void;
}

const SigningWalletContext = createContext<Ctx>({ signer: null, connect: async () => {}, disconnect: () => {} });
export const useSigningWallet = () => useContext(SigningWalletContext);

/**
 * Holds the wallet the visitor has connected for signing transactions (transfers and trades). Unlike the sign-in wallet, this one is kept connected so the page can
 * ask it to sign and send. The visitor chooses the wallet from those `useWallets` lists.
 */
export function SigningWalletProvider({ children }: { children: React.ReactNode }) {
  const [signer, setSigner] = useState<WalletSigner | null>(null);

  const connect = useCallback(async (option: WalletOption) => {
    const s = await option.connectSigner();
    setSigner(s);
  }, []);

  const disconnect = useCallback(() => setSigner(null), []);

  const value = useMemo(() => ({ signer, connect, disconnect }), [signer, connect, disconnect]);
  return <SigningWalletContext.Provider value={value}>{children}</SigningWalletContext.Provider>;
}
