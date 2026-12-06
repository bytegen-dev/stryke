"use client";

import { Check, ChevronDown, ExternalLink, Eye, Info, Plus, Wallet } from "lucide-react";
import Link from "next/link";
import { useState } from "react";
import { Hint } from "@/components/Hint";
import { Modal } from "@/components/kit/Modal";
import { MarkLoader } from "@/components/MarkLoader";
import { ChainIcon } from "@/components/kit/ChainIcon";
import { WalletAvatar } from "@/components/kit/WalletAvatar";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Popover, PopoverContent, PopoverTrigger } from "@/components/ui/popover";
import { useSigningWallet } from "@/components/SigningWalletProvider";
import { useWallets } from "@/components/useWallets";
import { DEFAULT_CHAIN, LIVE_CHAINS, SOON_CHAINS, chainOf, type ChainId } from "@/lib/chain/chains.ts";
import { shortMint } from "@/lib/format.ts";
import { nextConnectedName, privyWalletName, REPLAY_WALLET_NAME } from "@/lib/watch/name.ts";
import { DOC_PAGES } from "@/lib/links.ts";
import { rememberOwnWallet, useOwnWallets } from "@/lib/ownWallets.ts";
import { cn } from "@/lib/utils";
import { WalletCancelled, toBase64, type WalletOption, type WalletSigner } from "@/lib/wallet/standard.ts";
import { connectAndSign, EvmCancelled, findEvmWallets, type Eip1193 } from "@/lib/wallet/evm.ts";

/**
 * Adds a wallet to watch. The best way is to connect it and sign a short message, which shows it is yours (no transaction, no cost). A wallet can also be watched by its
 * address alone, with no extension and nothing signed: it is only read. Someone who signed in with a wallet extension can also watch that wallet in one click, since
 * signing in already proved it. A watch is one chain and one address: the chain is chosen first, and connecting (which is a Solana wallet) is only offered on Solana.
 */
export function AddWalletDialog({ open, onClose, ownWallet, replayWallet = false, taken = [], watched, onAdded }: { open: boolean; onClose: () => void; /** Whether the account's own wallet is its Stryke wallet, which is named so. */ replayWallet?: boolean; /** The names the wallets already watched have, so a new connected wallet is numbered after them. */ taken?: string[]; /** The account's own wallet, when it signed in with a wallet extension; otherwise null. */ ownWallet: string | null; /** The wallets already watched, each on its chain (one EVM address can be watched on one chain and not another). */ watched: { wallet: string; chain: string }[]; onAdded: () => void }) {
  const { wallets, refresh } = useWallets();
  const { adopt, adoptEvm, otherSigners } = useSigningWallet();
  const proven = useOwnWallets();
  const [chain, setChain] = useState<ChainId>(DEFAULT_CHAIN);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [choosing, setChoosing] = useState(false);
  const [byAddress, setByAddress] = useState(false);
  const [chainMenu, setChainMenu] = useState(false);
  const [soonOpen, setSoonOpen] = useState(false);
  const [address, setAddress] = useState("");
  const solana = chain === DEFAULT_CHAIN;

  /** Asks the server to start watching; true when it did. */
  async function post(body: object): Promise<boolean> {
    const res = await fetch("/api/watch", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify(body) });
    const j = (await res.json().catch(() => null)) as { error?: unknown } | null;
    if (!res.ok) {
      setError(typeof j?.error === "string" ? j.error : "Couldn't start watching.");
      return false;
    }
    return true;
  }

  async function run(work: () => Promise<boolean>) {
    setBusy(true);
    setError(null);
    setChoosing(false);
    try {
      if (await work()) {
        setAddress("");
        setByAddress(false);
        onAdded();
        onClose();
      }
    } catch (e) {
      setError(e instanceof WalletCancelled || e instanceof EvmCancelled ? "Cancelled. Nothing was signed." : e instanceof Error ? e.message : "Something went wrong. Try again.");
    } finally {
      setBusy(false);
    }
  }

  /** Asks the server for the text a wallet signs to show it is theirs, for watching. */
  async function challengeFor(address: string): Promise<string> {
    const res = await fetch("/api/auth/challenge", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ address, purpose: "watch" }) });
    const j = (await res.json().catch(() => null)) as { message?: unknown; error?: unknown } | null;
    if (!res.ok || typeof j?.message !== "string") throw new Error(typeof j?.error === "string" ? j.error : "Couldn't start that.");
    return j.message;
  }

  /**
   * Connects a wallet, has it sign a message made for watching, and watches the wallet that signed. The wallet stays connected where it can sign transactions, and is
   * remembered as the person's own, so its card offers Deposit and its positions can be traded and transferred.
   */
  const proveAndWatch = (w: WalletOption) =>
    run(async () => {
      let signer: WalletSigner | null = null;
      try {
        signer = await w.connectSigner();
      } catch (e) {
        if (e instanceof WalletCancelled) throw e;
      }
      let message = "";
      let address: string;
      let signature: string;
      if (signer?.signMessage) {
        address = signer.address;
        message = await challengeFor(address);
        signature = toBase64(await signer.signMessage(new TextEncoder().encode(message)));
      } else {
        // A wallet that cannot send transactions can still prove it is theirs; it is then not kept connected.
        signer = null;
        const signed = await w.signIn(async (a) => (message = await challengeFor(a)));
        address = signed.address;
        signature = signed.signature;
      }
      const added = await post({ message, signature, name: nextConnectedName(taken) });
      if (added) {
        rememberOwnWallet(address);
        if (signer) adopt(signer);
      }
      return added;
    });

  /** Watches one of the login's other Privy wallets (made or imported on the Account screen): Privy signs the watch message for it, with nothing to approve in an extension. */
  const watchPrivy = (signer: WalletSigner, name: string) =>
    run(async () => {
      if (!signer.signMessage) throw new Error("That wallet can't sign right now. Try again in a moment.");
      const message = await challengeFor(signer.address);
      const signature = toBase64(await signer.signMessage(new TextEncoder().encode(message)));
      const added = await post({ message, signature, name });
      if (added) rememberOwnWallet(signer.address);
      return added;
    });

  /** The EVM wallet extensions in this browser, once looked for. */
  const [evmWallets, setEvmWallets] = useState<Awaited<ReturnType<typeof findEvmWallets>>>([]);
  const [choosingEvm, setChoosingEvm] = useState(false);

  /** Connects an EVM extension wallet, has it sign the watch message, and watches it on the chosen chain. It stays connected so it can trade and send from here. */
  const proveEvm = (provider: Eip1193) =>
    run(async () => {
      setChoosingEvm(false);
      let message = "";
      const { address, signature, signer } = await connectAndSign(provider, async (a) => (message = await challengeFor(a)));
      const added = await post({ message, signature, chain, name: nextConnectedName(taken) });
      if (added) {
        rememberOwnWallet(address);
        adoptEvm(signer);
      }
      return added;
    });

  async function connectEvm() {
    setError(null);
    const found = await findEvmWallets();
    setEvmWallets(found);
    if (found.length === 0) setError("No EVM wallet found in this browser. Install MetaMask, Rabby or Coinbase Wallet, or track the wallet by its address.");
    else if (found.length === 1) void proveEvm(found[0].provider);
    else setChoosingEvm((c) => !c);
  }

  function connect() {
    refresh();
    setError(null);
    if (wallets.length === 0) setError("No Solana wallet found in this browser. Install Phantom, Solflare or Backpack, or open this page in your wallet's own browser. You can also watch it by its address.");
    else if (wallets.length === 1) void proveAndWatch(wallets[0]);
    else setChoosing((c) => !c);
  }

  // The wallet signed in with is a Solana one, so it can only be watched while Solana is chosen.
  const isWatched = (address: string) => watched.some((w) => w.chain === chain && w.wallet.toLowerCase() === address.toLowerCase());
  const canWatchOwn = solana && ownWallet !== null && !isWatched(ownWallet);
  // The login's other Privy Solana wallets, named as the Account screen names them, that are not watched yet.
  const privyToWatch = solana ? otherSigners.map((s, i) => ({ signer: s, name: privyWalletName("SOL", i + 1) })).filter((p) => p.signer.address !== ownWallet && !isWatched(p.signer.address)) : [];
  // On an EVM chain, the login's EVM wallets (Privy's, remembered in this browser as the person's own), named as the Account screen names them. They are only read, so
  // they are added by their address, with nothing to sign.
  const evmToWatch = solana ? [] : proven.filter((a) => a.startsWith("0x")).map((address, i) => ({ address, name: privyWalletName("EVM", i + 1) })).filter((w) => !isWatched(w.address));
  /** Every wallet of the account's own that can be added in one click, as rows above the other ways in. */
  const ownToWatch: { address: string; name: string; add: () => void }[] = [
    ...(canWatchOwn && ownWallet ? [{ address: ownWallet, name: replayWallet ? REPLAY_WALLET_NAME : "Wallet you signed in with", add: () => void run(() => post({ name: replayWallet ? REPLAY_WALLET_NAME : nextConnectedName(taken) })) }] : []),
    ...privyToWatch.map((p) => ({ address: p.signer.address, name: p.name, add: () => void watchPrivy(p.signer, p.name) })),
    ...evmToWatch.map((w) => ({ address: w.address, name: w.name, add: () => void run(() => post({ wallet: w.address, chain, name: w.name })) })),
  ];

  return (
    <Modal open={open} onClose={onClose} title="Add a wallet">
      <p className="text-sm leading-relaxed text-muted-foreground">The CoTrader reads the wallet&apos;s trades and tells you when your rules are met. It never moves anything without your permission.</p>

      <div className="flex flex-col gap-2">
        <h3 className="text-xs font-bold text-muted-foreground">Chain</h3>
        <Popover open={chainMenu} onOpenChange={setChainMenu}>
          <PopoverTrigger asChild>
            <button type="button" aria-haspopup="listbox" aria-expanded={chainMenu} aria-label="Chain" disabled={busy} className="flex h-10 w-full items-center justify-between gap-2 border border-input px-3 text-sm font-bold transition-colors hover:border-primary disabled:opacity-60">
              <span className="flex items-center gap-2"><ChainIcon chain={chain} className="size-4" /> {chainOf(chain).label}</span>
              <ChevronDown className={cn("size-4 text-muted-foreground transition-transform", chainMenu && "rotate-180")} aria-hidden />
            </button>
          </PopoverTrigger>
          <PopoverContent align="start" className="w-[var(--radix-popover-trigger-width)] gap-0 rounded-none border border-border bg-popover p-1 shadow-none ring-0">
            <div role="listbox" aria-label="Chain">
              {LIVE_CHAINS.map((c) => (
                <button
                  key={c.id}
                  type="button"
                  role="option"
                  aria-selected={c.id === chain}
                  onClick={() => {
                    setChain(c.id);
                    setAddress("");
                    setError(null);
                    setChoosing(false);
                    setChainMenu(false);
                  }}
                  className={cn("flex h-10 w-full items-center gap-2.5 px-2.5 text-left text-sm font-bold transition-colors hover:bg-secondary", c.id === chain && "bg-secondary")}
                >
                  <ChainIcon chain={c.id} className="size-4" />
                  <span className="min-w-0 flex-1 truncate">{c.label}</span>
                  {c.id === chain && <Check className="size-4 shrink-0 text-primary" aria-hidden />}
                </button>
              ))}
            </div>
            {/* The chains that are not ready, folded away. */}
            <button type="button" onClick={() => setSoonOpen((o) => !o)} aria-expanded={soonOpen} className="mt-1 flex h-9 w-full items-center justify-between gap-2 border-t border-border px-2.5 text-xs text-muted-foreground transition-colors hover:text-foreground">
              Coming soon ({SOON_CHAINS.length})
              <ChevronDown className={cn("size-4 transition-transform", soonOpen && "rotate-180")} aria-hidden />
            </button>
            {soonOpen && (
              <ul className="flex flex-col gap-0.5 px-2.5 pb-2 text-xs text-muted-foreground/70">
                {SOON_CHAINS.map((c) => (
                  <li key={c.label}>{c.note ? `${c.label} (${c.note})` : c.label}</li>
                ))}
              </ul>
            )}
          </PopoverContent>
        </Popover>
      </div>

      {ownToWatch.length > 0 && (
        <div className="flex flex-col gap-2 border-t border-border pt-4">
          <h3 className="text-xs font-bold text-muted-foreground">Your wallets, not watched yet</h3>
          <ul className="flex flex-col gap-2">
            {ownToWatch.map((w) => (
              <li key={w.address}>
                <button type="button" disabled={busy} onClick={w.add} className="tex-hover group flex w-full items-center gap-3 border border-border bg-secondary px-3 py-2.5 text-left transition-colors hover:border-primary/50 disabled:opacity-60">
                  <WalletAvatar address={w.address} size={28} className="shrink-0" />
                  <span className="flex min-w-0 flex-1 flex-col">
                    <span className="truncate text-sm font-bold">{w.name}</span>
                    <span className="truncate text-xs text-muted-foreground">{shortMint(w.address)}</span>
                  </span>
                  <span className="inline-flex shrink-0 items-center gap-1 text-sm font-bold text-primary">
                    <Plus className="size-4" aria-hidden /> Add
                  </span>
                </button>
              </li>
            ))}
          </ul>
        </div>
      )}

      <div className="flex flex-col gap-3 border-t border-border pt-4">
        {solana ? (
          <>
            <button type="button" onClick={connect} disabled={busy} aria-expanded={wallets.length > 1 ? choosing : undefined} className="cut-btn cut-btn-solid inline-flex h-12 items-center justify-center gap-2 px-6 text-sm font-bold disabled:opacity-60">
              {busy ? <MarkLoader className="size-4" /> : <Wallet className="size-4" aria-hidden />}
              Connect your wallet and sign
            </button>
            <p className="flex items-center justify-center gap-1.5 text-xs text-muted-foreground">
              <Hint text="Signing sends no transaction and costs nothing. It only shows you control the wallet." className="inline-flex items-center no-underline">
                <Info className="size-3.5" aria-label="More about signing" />
              </Hint>
              Free. Proves the wallet is yours.
            </p>
            <a href={DOC_PAGES.safety} target="_blank" rel="noopener noreferrer" className="mx-auto inline-flex items-center gap-1.5 text-xs text-muted-foreground underline underline-offset-4 transition-colors hover:text-foreground">
              Is this safe? Read the docs <ExternalLink className="size-3" aria-hidden />
              <span className="sr-only">(opens in a new tab)</span>
            </a>
            <Link href="/account?highlight=wallets" onClick={onClose} className="mx-auto whitespace-nowrap text-xs text-muted-foreground underline underline-offset-4 transition-colors hover:text-primary">
              Manage your Stryke wallets
            </Link>

            {choosing && (
              <div role="group" aria-label="Choose a wallet" className="flex flex-col gap-1 border border-border bg-popover p-2">
                {wallets.map((w) => (
                  <button key={w.id} type="button" onClick={() => void proveAndWatch(w)} className="flex h-9 items-center gap-2 px-2 text-left text-sm font-bold transition-colors hover:bg-muted hover:text-primary">
                    {w.icon ? (
                      // eslint-disable-next-line @next/next/no-img-element -- the wallet's own small icon, a data address, nothing for the image optimiser to do
                      <img src={w.icon} alt="" className="size-5 shrink-0" />
                    ) : (
                      <Wallet className="size-4 shrink-0" aria-hidden />
                    )}
                    {w.label}
                  </button>
                ))}
              </div>
            )}
          </>
        ) : chainOf(chain).evmChainId ? (
          <>
            <button type="button" onClick={() => void connectEvm()} disabled={busy} aria-expanded={evmWallets.length > 1 ? choosingEvm : undefined} className="cut-btn cut-btn-solid inline-flex h-12 items-center justify-center gap-2 px-6 text-sm font-bold disabled:opacity-60">
              {busy ? <MarkLoader className="size-4" /> : <Wallet className="size-4" aria-hidden />}
              Connect your wallet and sign
            </button>
            <p className="text-center text-xs text-muted-foreground">Free. Proves the wallet is yours, and lets it trade and send on {chainOf(chain).label} from here.</p>
            {choosingEvm && (
              <div role="group" aria-label="Choose a wallet" className="flex flex-col gap-1 border border-border bg-popover p-2">
                {evmWallets.map((w) => (
                  <button key={w.id} type="button" onClick={() => void proveEvm(w.provider)} className="flex h-9 items-center gap-2 px-2 text-left text-sm font-bold transition-colors hover:bg-muted hover:text-primary">
                    {w.icon ? (
                      // eslint-disable-next-line @next/next/no-img-element -- the wallet's own small icon, a data address, nothing for the image optimiser to do
                      <img src={w.icon} alt="" className="size-5 shrink-0" />
                    ) : (
                      <Wallet className="size-4 shrink-0" aria-hidden />
                    )}
                    {w.name}
                  </button>
                ))}
              </div>
            )}
          </>
        ) : (
          <p className="text-xs leading-relaxed text-muted-foreground">
            Connecting isn’t available on {chainOf(chain).label} yet. Track a wallet by its address below.
          </p>
        )}
      </div>

      <div className="flex flex-col gap-3 border-t border-border pt-4">
        {/* The other way in, as plain to see as the first: paste an address, nothing to sign. */}
        <button type="button" onClick={() => setByAddress((v) => !v)} aria-expanded={byAddress} className="cut-btn inline-flex h-12 items-center justify-center gap-2 px-6 text-sm font-bold">
          <Eye className="size-4" aria-hidden />
          Track wallet
        </button>
        {!byAddress && <p className="text-center text-xs text-muted-foreground">Paste an address. Nothing to sign.</p>}
        {byAddress && (
          <form
            className="flex flex-col gap-2"
            onSubmit={(e) => {
              e.preventDefault();
              if (address.trim()) void run(() => post({ wallet: address.trim(), chain }));
            }}
          >
            {/* The box and the button meet with no gap, as in Replay's forms: the box has its bottom-left corner cut, the button its top-right. */}
            <div className="flex">
              <div className="cut-bl h-11 min-w-0 flex-1">
                <Input value={address} onChange={(e) => setAddress(e.target.value)} placeholder={`${chainOf(chain).label} wallet address`} aria-label="Wallet address" autoFocus className="h-full w-full rounded-none border-0 bg-transparent px-3 text-sm shadow-none focus-visible:ring-0" />
              </div>
              <Button type="submit" disabled={busy || !address.trim()} className="cut-tr cut-primary h-11 shrink-0 gap-2 rounded-none border-0 px-5 text-sm font-bold text-primary-foreground">
                {busy && <MarkLoader className="size-4" />}
                Track
              </Button>
            </div>
          </form>
        )}
      </div>

      {error && (
        <p role="alert" className="border border-destructive/50 bg-destructive/10 px-3.5 py-3 text-sm font-bold">
          {error}
        </p>
      )}
    </Modal>
  );
}
