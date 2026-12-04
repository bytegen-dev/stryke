"use client";

import { useMemo } from "react";
import { useSigningWallet } from "@/components/SigningWalletProvider";
import { useMe } from "@/components/useMe";
import type { DepositWallet } from "@/components/DepositDialog";
import { useOwnWallets } from "@/lib/ownWallets.ts";
import { privyWalletName } from "@/lib/watch/name.ts";

/**
 * The wallets money can be deposited into: the ones the person can use, which are their Stryke wallet (an email or Google login) or their own wallet, one connected to sign
 * with, and the rest of their own. Each is named as the Account screen names it by default: My SOL wallet, My SOL wallet 2, My EVM wallet, My EVM wallet 2, with the EVM
 * ones in the order the login lists them.
 */
export function useDepositWallets(): DepositWallet[] {
  const me = useMe();
  const { signer, evmWallets } = useSigningWallet();
  const proven = useOwnWallets();
  return useMemo(() => {
    const out: DepositWallet[] = [];
    if (me) out.push({ address: me.account.wallet, label: me.account.login ? "Stryke wallet" : "Your wallet" });
    if (signer && !out.some((w) => w.address === signer.address)) out.push({ address: signer.address, label: "Connected wallet" });
    const isEvm = (a: string) => a.startsWith("0x");
    const lower = evmWallets.map((a) => a.toLowerCase());
    const rest = proven.filter((address) => !out.some((w) => w.address === address));
    const evm = rest.filter(isEvm).sort((a, b) => (lower.indexOf(a.toLowerCase()) + 1 || 1e9) - (lower.indexOf(b.toLowerCase()) + 1 || 1e9));
    rest.filter((a) => !isEvm(a)).forEach((address, i) => out.push({ address, label: privyWalletName("SOL", i + 1) }));
    evm.forEach((address, i) => out.push({ address, label: privyWalletName("EVM", i + 1) }));
    return out;
  }, [me, signer, proven, evmWallets]);
}
