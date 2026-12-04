"use client";

import { usePrivy } from "@privy-io/react-auth";
import { useSignAndSendTransaction, useSignMessage, useSignTransaction, useWallets } from "@privy-io/react-auth/solana";
import { getBase58Decoder } from "@solana/kit";
import { useEffect, useMemo, useRef } from "react";
import { useSigningWallet } from "@/components/SigningWalletProvider";
import { rememberOwnWallet } from "@/lib/ownWallets.ts";
import { sendSignedPaperTx } from "@/lib/paper/send.ts";
import type { WalletSigner } from "@/lib/wallet/standard.ts";

/**
 * Offers the signed-in person's own Stryke wallet (the embedded Solana wallet Privy made for their email or Google login) as the wallet that signs: paper trades, and real trades and
 * transfers. Privy keeps the key: the app can only ask it to sign, and Privy shows the person what they are signing. A paper trade is signed here and the app sends it on devnet
 * through its own route (which is also what lets a local chain stand in for devnet); a real transaction is signed and sent by Privy on the main network. It draws nothing. Mounted inside PrivyProvider, and only when Privy is set up.
 */
export function PrivySigner() {
  const { authenticated, user, ready: privyReady } = usePrivy();
  const { wallets, ready } = useWallets();
  const { signMessage } = useSignMessage();
  const { signTransaction } = useSignTransaction();
  const { signAndSendTransaction } = useSignAndSendTransaction();
  const { setReplayWallet, setReplayChecked, setOtherSigners } = useSigningWallet();

  // The login's own embedded Solana wallets: a connected list can also hold external wallets, so each is matched to what this login owns. The first one Privy made (HD index 0)
  // is the Stryke wallet; the others were made later on the Account screen or imported by their private key.
  const { main, others } = useMemo(() => {
    if (!authenticated || !user || !ready) return { main: null, others: [] as string[] };
    const owned = (user.linkedAccounts ?? []).filter((a) => a.type === "wallet" && wallets.some((w) => w.address === a.address)) as { address: string; imported?: boolean; walletIndex?: number | null }[];
    const made = owned.filter((a) => !a.imported).sort((a, b) => (a.walletIndex ?? 0) - (b.walletIndex ?? 0))[0] ?? null;
    return { main: made?.address ?? null, others: owned.filter((a) => a.address !== made?.address).map((a) => a.address) };
  }, [authenticated, user, ready, wallets]);

  // Every wallet Privy keeps for this login (Solana or EVM, made here or imported) is the person's own, so it is offered for deposits like any wallet they proved.
  const privyOwned = (user?.linkedAccounts ?? []).filter((a) => a.type === "wallet" && (a.walletClientType === "privy" || a.walletClientType === "privy-v2")).map((a) => (a as { address: string }).address).join(",");
  useEffect(() => {
    if (authenticated && privyOwned) for (const address of privyOwned.split(",")) rememberOwnWallet(address);
  }, [authenticated, privyOwned]);

  // The hooks give new functions on every render; the signers read the latest through these, so they do not have to be remade each time.
  const latest = useRef({ signMessage, signTransaction, signAndSendTransaction, wallets });
  useEffect(() => {
    latest.current = { signMessage, signTransaction, signAndSendTransaction, wallets };
  });

  const othersKey = others.join(",");
  useEffect(() => {
    setReplayWallet(main ? privySigner(main, latest) : null);
    return () => setReplayWallet(null);
  }, [main, setReplayWallet]);
  useEffect(() => {
    setOtherSigners(othersKey ? othersKey.split(",").map((a) => privySigner(a, latest)) : []);
    return () => setOtherSigners([]);
  }, [othersKey, setOtherSigners]);

  // Known once Privy has started and, for someone logged in, has said which wallets they have: before that, "no Stryke wallet" would only be a guess.
  const checked = privyReady && (!authenticated || (ready && !!user));
  useEffect(() => {
    setReplayChecked(checked);
  }, [checked, main, setReplayChecked]);

  return null;
}

type Latest = React.RefObject<{ signMessage: ReturnType<typeof useSignMessage>["signMessage"]; signTransaction: ReturnType<typeof useSignTransaction>["signTransaction"]; signAndSendTransaction: ReturnType<typeof useSignAndSendTransaction>["signAndSendTransaction"]; wallets: ReturnType<typeof useWallets>["wallets"] }>;

/** A signer for one of the login's embedded wallets, which Privy signs for. */
function privySigner(address: string, latest: Latest): WalletSigner {
  const get = () => {
    const l = latest.current;
    const wallet = l.wallets.find((w) => w.address === address);
    if (!wallet) throw new Error("This wallet isn't ready. Try again in a moment.");
    return { ...l, wallet };
  };
  return {
    address,
    async signMessage(message) {
      const { wallet, signMessage: sign } = get();
      return (await sign({ wallet, message })).signature;
    },
    async signTransaction(transaction) {
      const { wallet, signTransaction: sign } = get();
      return (await sign({ transaction, wallet, chain: "solana:mainnet" })).signedTransaction;
    },
    async signAndSendTransaction(transaction, options) {
      const { wallet, signTransaction: sign, signAndSendTransaction: send } = get();
      // A paper trade is signed here and sent to devnet through the app's own route. Anything else is a real transaction on the main network: Privy shows what it is, the person
      // approves it, and Privy signs and sends it.
      if (options?.chain === "solana:devnet") {
        const { signedTransaction } = await sign({ transaction, wallet, chain: "solana:devnet" });
        return sendSignedPaperTx(signedTransaction);
      }
      const { signature } = await send({ transaction, wallet, chain: "solana:mainnet" });
      return getBase58Decoder().decode(signature);
    },
  };
}
