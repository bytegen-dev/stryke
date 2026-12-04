"use client";

import { createContext, useCallback, useContext, useMemo, useState } from "react";
import { privyEnabled } from "@/lib/privy/client.ts";
import type { WalletOption, WalletSigner } from "@/lib/wallet/standard.ts";
import type { EvmSigner, EvmTx } from "@/lib/wallet/evm.ts";
import type { TypedData } from "@/lib/perps/hyperliquid.ts";

interface Ctx {
  /** The wallet connected by choice from this browser, which real trades and transfers sign with. */
  signer: WalletSigner | null;
  /** The wallet real trades and transfers sign with: one connected by choice, otherwise the signed-in person's own Stryke wallet (Privy's), which signs and sends on the main network too. */
  liveSigner: WalletSigner | null;
  /** The wallet paper trading signs with: one connected by choice, otherwise the signed-in person's own Stryke wallet (Privy's), if they signed in that way. It signs on the test network only, so it is not offered to real trades. */
  paperSigner: WalletSigner | null;
  /** Whether the signer is the person's Stryke wallet. */
  isReplayWallet: boolean;
  /** Whether the person has a Stryke wallet to sign with, as they signed in with email or Google. */
  hasReplayWallet: boolean;
  /** Connect a wallet option for signing and store the signer. */
  connect: (option: WalletOption) => Promise<void>;
  /** The signer for one wallet: the connected one if that is the wallet, otherwise the Stryke wallet if that is, otherwise null. Both can be in use at once, so a wallet is signed with by its own address, not by whichever was chosen last. */
  signerFor: (address: string) => WalletSigner | null;
  /** The Stryke wallet's address, or null when there is none. */
  replayAddress: string | null;
  /** Keep a signer that is already connected (the wallet just proved it is theirs), without asking the wallet again. */
  adopt: (signer: WalletSigner) => void;
  /** Drop a wallet connected by choice: signing goes back to the Stryke wallet where there is one. */
  disconnect: () => void;
  /** For the Privy bridge: the Stryke wallet as a signer (null when there is none). */
  setReplayWallet: (signer: WalletSigner | null) => void;
  /** The login's other Privy wallets: made on the Account screen or imported by their private key. They sign like the Stryke wallet, each for its own address. */
  otherSigners: WalletSigner[];
  /** For the Privy bridge: the other Privy wallets as signers. */
  setOtherSigners: (signers: WalletSigner[]) => void;
  /** Whether it is known yet if there is a Stryke wallet. On a reload Privy takes a moment to say, and until then "no wallet" would be a guess. Always true where Privy is not set up. */
  replayChecked: boolean;
  setReplayChecked: (checked: boolean) => void;
  /** The login's Privy EVM wallets, in the order Privy made them. Empty for a login without any (a wallet extension). */
  evmWallets: string[];
  /** Has one of those EVM wallets sign a text message (EIP-191), answering the signature as hex. Null where Privy is not in use. */
  signEvm: ((address: string, message: string) => Promise<string>) | null;
  /** For the Privy bridge: the EVM wallets, how to sign with them and how to send from them. */
  setEvm: (evm: EvmBridge) => void;
  /** The signer for one EVM wallet: a Privy one, or an extension wallet connected in this visit. Null when it can't sign here now. */
  evmSignerFor: (address: string) => EvmSigner | null;
  /** Keep an extension wallet's signer that was just connected (it proved it is theirs), so it can trade and send. */
  adoptEvm: (signer: EvmSigner) => void;
}

type EvmBridge = { wallets: string[]; sign: ((address: string, message: string) => Promise<string>) | null; send?: ((address: string, tx: EvmTx) => Promise<`0x${string}`>) | null; typed?: ((address: string, data: TypedData) => Promise<`0x${string}`>) | null };

const SigningWalletContext = createContext<Ctx>({ signer: null, liveSigner: null, paperSigner: null, isReplayWallet: false, hasReplayWallet: false, connect: async () => {}, signerFor: () => null, replayAddress: null, adopt: () => {}, disconnect: () => {}, setReplayWallet: () => {}, otherSigners: [], setOtherSigners: () => {}, replayChecked: true, setReplayChecked: () => {}, evmWallets: [], signEvm: null, setEvm: () => {}, evmSignerFor: () => null, adoptEvm: () => {} });
export const useSigningWallet = () => useContext(SigningWalletContext);

/**
 * Holds the wallet that signs transactions (transfers, trades and paper trades). A wallet the visitor connects from their browser is kept connected so the page can ask it to
 * sign and send; the visitor chooses it from those `useWallets` lists. Someone who signed in with email or Google has a Stryke wallet (Privy's embedded one) and signs with
 * it without connecting anything, until they choose another.
 */
export function SigningWalletProvider({ children }: { children: React.ReactNode }) {
  const [chosen, setChosen] = useState<WalletSigner | null>(null);
  const [replay, setReplay] = useState<WalletSigner | null>(null);
  const [imported, setImported] = useState<WalletSigner[]>([]);
  const [replayChecked, setReplayChecked] = useState(() => !privyEnabled());
  const [evm, setEvmState] = useState<EvmBridge>({ wallets: [], sign: null, send: null });
  const setEvm = useCallback((next: EvmBridge) => setEvmState((prev) => (prev.sign === next.sign && prev.send === next.send && prev.typed === next.typed && prev.wallets.join(",") === next.wallets.join(",") ? prev : next)), []);
  const [evmConnected, setEvmConnected] = useState<EvmSigner[]>([]);
  const adoptEvm = useCallback((signer: EvmSigner) => setEvmConnected((prev) => [signer, ...prev.filter((s) => s.address.toLowerCase() !== signer.address.toLowerCase())]), []);
  const evmSignerFor = useCallback(
    (address: string): EvmSigner | null => {
      const a = address.toLowerCase();
      const { send, typed } = evm;
      const privy = evm.wallets.find((w) => w.toLowerCase() === a);
      if (privy && send && typed) return { address: privy, sendTransaction: (tx) => send(privy, tx), signTypedData: (data) => typed(privy, data) };
      return evmConnected.find((s) => s.address.toLowerCase() === a) ?? null;
    },
    [evm, evmConnected],
  );

  const connect = useCallback(async (option: WalletOption) => {
    const s = await option.connectSigner();
    setChosen(s);
  }, []);

  const signerFor = useCallback((address: string) => (chosen?.address === address ? chosen : replay?.address === address ? replay : (imported.find((s) => s.address === address) ?? null)), [chosen, replay, imported]);
  const setOtherSigners = useCallback((list: WalletSigner[]) => setImported((prev) => (prev.length === list.length && prev.every((s, i) => s.address === list[i].address) ? prev : list)), []);
  const adopt = useCallback((s: WalletSigner) => setChosen(s), []);
  const disconnect = useCallback(() => setChosen(null), []);
  const setReplayWallet = useCallback((s: WalletSigner | null) => setReplay((prev) => (prev?.address === s?.address ? (s ? prev : null) : s)), []);

  const value = useMemo<Ctx>(
    () => ({ signer: chosen, liveSigner: chosen ?? replay, paperSigner: chosen ?? replay, isReplayWallet: !chosen && !!replay, hasReplayWallet: !!replay, signerFor, replayAddress: replay?.address ?? null, connect, adopt, disconnect, setReplayWallet, otherSigners: imported, setOtherSigners, replayChecked, setReplayChecked, evmWallets: evm.wallets, signEvm: evm.sign, setEvm, evmSignerFor, adoptEvm }),
    [chosen, replay, imported, signerFor, connect, adopt, disconnect, setReplayWallet, setOtherSigners, replayChecked, evm, setEvm, evmSignerFor, adoptEvm],
  );
  return <SigningWalletContext.Provider value={value}>{children}</SigningWalletContext.Provider>;
}
