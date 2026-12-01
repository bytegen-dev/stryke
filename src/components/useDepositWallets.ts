"use client";

import { useMemo } from "react";
import { useSigningWallet } from "@/components/SigningWalletProvider";
import { useMe } from "@/components/useMe";
import type { DepositWallet } from "@/components/DepositDialog";
import { useOwnWallets } from "@/lib/ownWallets.ts";

/** The wallets money can be deposited into: the ones the person can use, which are their Replay wallet (an email or Google login) or their own wallet, and one connected to sign with. */
export function useDepositWallets(): DepositWallet[] {
  const me = useMe();
  const { signer } = useSigningWallet();
  const proven = useOwnWallets();
  return useMemo(() => {
    const out: DepositWallet[] = [];
    if (me) out.push({ address: me.account.wallet, label: me.account.login ? "Replay wallet" : "Your wallet" });
    if (signer && !out.some((w) => w.address === signer.address)) out.push({ address: signer.address, label: "Connected wallet" });
    for (const address of proven) if (!out.some((w) => w.address === address)) out.push({ address, label: "Your wallet" });
    return out;
  }, [me, signer, proven]);
}
