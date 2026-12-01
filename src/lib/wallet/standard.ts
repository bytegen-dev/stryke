/**
 * Signing in with a wallet the visitor already has. Wallets announce themselves to the page through the Wallet Standard (the open protocol Phantom, Solflare,
 * Backpack, Jupiter, OKX, Coinbase, Glow and most others use), so the list is whatever is installed, with each wallet's own name and icon. Signing a message sends no
 * transaction and costs nothing; the wallet is disconnected again straight away, so the site keeps no connection to it.
 *
 * This reaches only a wallet in this browser (an extension, or the page opened in the wallet's own browser), not one on another device.
 */

import { getBase58Decoder } from "@solana/kit";

export interface SignedIn {
  address: string;
  /** The wallet's signature of the message, base64. */
  signature: string;
}

/** A wallet kept connected so the page can ask it to sign and send transactions (transfers and trades). */
export interface WalletSigner {
  address: string;
  /**
   * Signs and sends a transaction, returning its signature. Throws if the wallet declines. `chain` ("solana:devnet") names the network to send it on; without it the
   * main network is used (a wallet needs a chain to be named, and answers "invalid chain" without one).
   */
  signAndSendTransaction(transaction: Uint8Array, options?: { chain?: string }): Promise<string>;
  /** Signs a message (it sends nothing and costs nothing), returning the signature. Throws if the wallet declines. */
  signMessage?(message: Uint8Array): Promise<Uint8Array>;
  /** Signs a transaction without sending it, returning the signed bytes (for a transfer whose fee is paid by someone else, who sends it). Throws if the wallet declines. */
  signTransaction?(transaction: Uint8Array): Promise<Uint8Array>;
}

export interface WalletOption {
  id: string;
  label: string;
  /** The wallet's own icon (a data address), when it gave one. */
  icon?: string;
  /**
   * Connects, learns the wallet's address, asks `messageFor` for the text to sign (it needs the address), has the wallet sign it, and disconnects. Throws
   * WalletCancelled when the visitor says no, and an ordinary error for anything else.
   */
  signIn: (messageFor: (address: string) => Promise<string>) => Promise<SignedIn>;
  /**
   * Connects and keeps the connection, returning a signer the page can ask to sign and send transactions. The wallet must support `solana:signAndSendTransaction`.
   * Throws WalletCancelled when the visitor says no, and an ordinary error when the wallet cannot sign transactions.
   */
  connectSigner: () => Promise<WalletSigner>;
}

/** The visitor closed the wallet's prompt or said no. Not a failure: the page says so quietly. */
export class WalletCancelled extends Error {
  constructor() {
    super("Connection cancelled");
  }
}

function declined(e: unknown): boolean {
  const x = e as { code?: unknown; message?: unknown } | null;
  return x?.code === 4001 || (typeof x?.message === "string" && /reject|declin|cancel|denied|closed/i.test(x.message));
}

interface StandardAccount {
  address: string;
}
/** The parts of a Wallet Standard wallet used here. */
export interface StandardWallet {
  name: string;
  icon?: string;
  chains?: readonly string[];
  accounts?: readonly StandardAccount[];
  features: Record<string, unknown>;
}

export const toBase64 = (bytes: Uint8Array) => btoa(String.fromCharCode(...bytes));

/** A Wallet Standard wallet as an option, or null when it cannot connect, cannot sign a message, or is not a Solana wallet. */
export function standardOption(w: StandardWallet): WalletOption | null {
  const connect = w.features?.["standard:connect"] as { connect(): Promise<{ accounts?: readonly StandardAccount[] }> } | undefined;
  const signMessage = w.features?.["solana:signMessage"] as { signMessage(input: { account: StandardAccount; message: Uint8Array }): Promise<readonly { signature: Uint8Array }[]> } | undefined;
  if (typeof connect?.connect !== "function" || typeof signMessage?.signMessage !== "function") return null;
  if (w.chains && w.chains.length > 0 && !w.chains.some((c) => c.startsWith("solana:"))) return null;
  const disconnect = w.features["standard:disconnect"] as { disconnect(): Promise<unknown> } | undefined;
  return {
    id: `standard:${w.name}`,
    label: w.name,
    icon: typeof w.icon === "string" && w.icon.startsWith("data:image/") ? w.icon : undefined,
    async signIn(messageFor) {
      try {
        const res = await connect.connect();
        const account = res?.accounts?.[0] ?? w.accounts?.[0];
        if (!account?.address) throw new Error("The wallet did not give an address.");
        const message = await messageFor(account.address);
        const out = await signMessage.signMessage({ account, message: new TextEncoder().encode(message) });
        const signature = out?.[0]?.signature;
        if (!signature) throw new Error("The wallet did not sign.");
        return { address: account.address, signature: toBase64(signature) };
      } catch (e) {
        if (declined(e)) throw new WalletCancelled();
        throw e;
      } finally {
        try {
          await disconnect?.disconnect();
        } catch {
          /* already disconnected, or the wallet does not support it: nothing to do */
        }
      }
    },
    async connectSigner() {
      const signSend = w.features?.["solana:signAndSendTransaction"] as { signAndSendTransaction(input: { account: StandardAccount; transaction: Uint8Array; chain?: string }): Promise<readonly { signature: Uint8Array }[]> } | undefined;
      if (typeof signSend?.signAndSendTransaction !== "function") throw new Error("This wallet cannot sign and send transactions.");
      try {
        const res = await connect.connect();
        const account = res?.accounts?.[0] ?? w.accounts?.[0];
        if (!account?.address) throw new Error("The wallet did not give an address.");
        const signMessage = w.features?.["solana:signMessage"] as { signMessage(input: { account: StandardAccount; message: Uint8Array }): Promise<readonly { signature: Uint8Array }[]> } | undefined;
        return {
          address: account.address,
          async signMessage(message) {
            if (typeof signMessage?.signMessage !== "function") throw new Error("This wallet cannot sign messages.");
            const out = await signMessage.signMessage({ account, message });
            const sig = out?.[0]?.signature;
            if (!sig) throw new Error("The wallet did not sign.");
            return sig;
          },
          async signTransaction(transaction) {
            const sign = w.features?.["solana:signTransaction"] as { signTransaction(input: { account: StandardAccount; transaction: Uint8Array; chain?: string }): Promise<readonly { signedTransaction: Uint8Array }[]> } | undefined;
            if (typeof sign?.signTransaction !== "function") throw new Error("This wallet cannot sign without sending.");
            try {
              const out = await sign.signTransaction({ account, transaction, chain: "solana:mainnet" });
              const signed = out?.[0]?.signedTransaction;
              if (!signed) throw new Error("The wallet did not sign.");
              return signed;
            } catch (e) {
              if (declined(e)) throw new WalletCancelled();
              throw e;
            }
          },
          async signAndSendTransaction(transaction, options) {
            const out = await signSend.signAndSendTransaction({ account, transaction, chain: options?.chain ?? "solana:mainnet" });
            const sig = out?.[0]?.signature;
            if (!sig) throw new Error("The wallet did not return a signature.");
            return getBase58Decoder().decode(sig);
          },
        };
      } catch (e) {
        if (declined(e)) throw new WalletCancelled();
        throw e;
      }
    },
  };
}

/** What the page can reach: `window`, or a stand-in in tests. */
export type WalletHost = EventTarget;

/**
 * Listens for wallets and tells `onChange` the full list each time it grows. A page and a wallet find each other with two events: the page announces
 * "wallet-standard:app-ready" (carrying a `register` function) for wallets already waiting, and listens for "wallet-standard:register-wallet" from wallets that load
 * later. Returns `refresh` (tell `onChange` again) and `stop`.
 */
export function watchWallets(host: WalletHost, onChange: (wallets: WalletOption[]) => void): { refresh: () => void; stop: () => void } {
  const standard: StandardWallet[] = [];
  let stopped = false;
  const list = (): WalletOption[] => {
    const seen = new Set<string>();
    const out: WalletOption[] = [];
    for (const w of standard) {
      const o = standardOption(w);
      if (!o) continue;
      const key = o.label.trim().toLowerCase();
      if (seen.has(key)) continue;
      seen.add(key);
      out.push(o);
    }
    return out;
  };
  const refresh = () => {
    if (!stopped) onChange(list());
  };
  const api = {
    register(...wallets: StandardWallet[]) {
      standard.push(...wallets);
      refresh();
      return () => {
        for (const w of wallets) {
          const i = standard.indexOf(w);
          if (i >= 0) standard.splice(i, 1);
        }
        refresh();
      };
    },
  };
  const onRegister = (e: Event) => {
    const callback = (e as CustomEvent).detail;
    if (typeof callback !== "function") return;
    try {
      callback(api);
    } catch {
      /* one wallet failing to register is no reason to lose the others */
    }
  };
  host.addEventListener("wallet-standard:register-wallet", onRegister);
  try {
    host.dispatchEvent(new CustomEvent("wallet-standard:app-ready", { detail: api }));
  } catch {
    /* no CustomEvent here: no wallets can be found */
  }
  // The first look is a tick later, so the caller is not told before it is ready to be.
  setTimeout(refresh, 0);
  return {
    refresh,
    stop: () => {
      stopped = true;
      host.removeEventListener("wallet-standard:register-wallet", onRegister);
    },
  };
}
