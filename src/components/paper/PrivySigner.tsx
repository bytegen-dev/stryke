"use client";

import { usePrivy } from "@privy-io/react-auth";
import { useSignMessage, useSignTransaction, useWallets } from "@privy-io/react-auth/solana";
import { useEffect, useMemo, useRef } from "react";
import { useSigningWallet } from "@/components/SigningWalletProvider";
import { sendSignedPaperTx } from "@/lib/paper/send.ts";

/**
 * Offers the signed-in person's own Replay wallet (the embedded Solana wallet Privy made for their email or Google login) as the wallet that signs. Privy keeps the key: the app
 * can only ask it to sign, and Privy shows the person what they are signing. For a transaction it signs without sending, and the app sends it on devnet through its own route,
 * which is also what lets a local chain stand in for devnet. It draws nothing. Mounted inside PrivyProvider, and only when Privy is set up.
 */
export function PrivySigner() {
  const { authenticated, user, ready: privyReady } = usePrivy();
  const { wallets, ready } = useWallets();
  const { signMessage } = useSignMessage();
  const { signTransaction } = useSignTransaction();
  const { setReplayWallet, setReplayChecked } = useSigningWallet();

  // The login's own embedded Solana wallet: a connected list can also hold external wallets, so it is matched to what this login owns.
  const embedded = useMemo(() => {
    if (!authenticated || !user || !ready) return null;
    const owned = user.linkedAccounts ?? [];
    return wallets.find((w) => owned.some((a) => a.type === "wallet" && a.address === w.address)) ?? null;
  }, [authenticated, user, ready, wallets]);

  // The hooks give new functions on every render; the signer reads the latest through these, so it does not have to be remade each time.
  const latest = useRef({ signMessage, signTransaction, embedded });
  useEffect(() => {
    latest.current = { signMessage, signTransaction, embedded };
  });

  const address = embedded?.address ?? null;
  useEffect(() => {
    if (!address) {
      setReplayWallet(null);
      return;
    }
    setReplayWallet({
      address,
      async signMessage(message) {
        const { embedded: wallet, signMessage: sign } = latest.current;
        if (!wallet) throw new Error("Your Replay wallet isn't ready. Try again in a moment.");
        return (await sign({ wallet, message })).signature;
      },
      async signAndSendTransaction(transaction, options) {
        const { embedded: wallet, signTransaction: sign } = latest.current;
        if (!wallet) throw new Error("Your Replay wallet isn't ready. Try again in a moment.");
        if (options?.chain !== "solana:devnet") throw new Error("Your Replay wallet only signs paper trades here.");
        const { signedTransaction } = await sign({ transaction, wallet, chain: "solana:devnet" });
        return sendSignedPaperTx(signedTransaction);
      },
    });
    return () => setReplayWallet(null);
  }, [address, setReplayWallet]);

  // Known once Privy has started and, for someone logged in, has said which wallets they have: before that, "no Replay wallet" would only be a guess.
  const checked = privyReady && (!authenticated || (ready && !!user));
  useEffect(() => {
    setReplayChecked(checked);
  }, [checked, address, setReplayChecked]);

  return null;
}
