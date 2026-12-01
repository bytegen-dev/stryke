"use client";

import { useMemo } from "react";
import { useSigningWallet } from "@/components/SigningWalletProvider";
import { useMe } from "@/components/useMe";
import type { DepositWallet } from "@/components/DepositDialog";

/** The wallets money can be deposited into: the ones the person can use, which are their Replay wallet (an email or Google login) or their own wallet, and one connected to sign with. */
export function useDepositWallets(): DepositWallet[] {
  const me = useMe();
  const { signer } = useSigningWallet();
  return useMemo(() => {
    const out: DepositWallet[] = [];
    if (me) out.push({ address: me.account.wallet, label: me.account.login ? "Replay wallet" : "Your wallet" });
    if (signer && !out.some((w) => w.address === signer.address)) out.push({ address: signer.address, label: "Connected wallet" });
    return out;
  }, [me, signer]);
}
