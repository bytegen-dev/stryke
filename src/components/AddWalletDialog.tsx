"use client";

import { ExternalLink, Info, Wallet } from "lucide-react";
import { useState } from "react";
import { Hint } from "@/components/Hint";
import { Modal } from "@/components/kit/Modal";
import { MarkLoader } from "@/components/MarkLoader";
import { ChainIcon } from "@/components/kit/ChainIcon";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { useWallets } from "@/components/useWallets";
import { DEFAULT_CHAIN, LIVE_CHAINS, SOON_CHAINS, chainOf, type ChainId } from "@/lib/chain/chains.ts";
import { shortMint } from "@/lib/format.ts";
import { DOC_PAGES } from "@/lib/links.ts";
import { cn } from "@/lib/utils";
import { WalletCancelled, type WalletOption } from "@/lib/wallet/standard.ts";

/**
 * Adds a wallet to watch. The best way is to connect it and sign a short message, which shows it is yours (no transaction, no cost). A wallet can also be watched by its
 * address alone, with no extension and nothing signed: it is only read. Someone who signed in with a wallet extension can also watch that wallet in one click, since
 * signing in already proved it. A watch is one chain and one address: the chain is chosen first, and connecting (which is a Solana wallet) is only offered on Solana.
 */
export function AddWalletDialog({ open, onClose, ownWallet, watched, onAdded }: { open: boolean; onClose: () => void; /** The account's own wallet, when it signed in with a wallet extension; otherwise null. */ ownWallet: string | null; watched: string[]; onAdded: () => void }) {
  const { wallets, refresh } = useWallets();
  const [chain, setChain] = useState<ChainId>(DEFAULT_CHAIN);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [choosing, setChoosing] = useState(false);
  const [byAddress, setByAddress] = useState(false);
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
      setError(e instanceof WalletCancelled ? "Cancelled. Nothing was signed." : e instanceof Error ? e.message : "Something went wrong. Try again.");
    } finally {
      setBusy(false);
    }
  }

  /** Connects a wallet, has it sign a message made for watching, and watches the wallet that signed. */
  const proveAndWatch = (w: WalletOption) =>
    run(async () => {
      let message = "";
      const { signature } = await w.signIn(async (a) => {
        const res = await fetch("/api/auth/challenge", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ address: a, purpose: "watch" }) });
        const j = (await res.json().catch(() => null)) as { message?: unknown; error?: unknown } | null;
        if (!res.ok || typeof j?.message !== "string") throw new Error(typeof j?.error === "string" ? j.error : "Couldn't start that.");
        message = j.message;
        return message;
      });
      return post({ message, signature });
    });

  function connect() {
    refresh();
    setError(null);
    if (wallets.length === 0) setError("No Solana wallet found in this browser. Install Phantom, Solflare or Backpack, or open this page in your wallet's own browser. You can also watch it by its address.");
    else if (wallets.length === 1) void proveAndWatch(wallets[0]);
    else setChoosing((c) => !c);
  }

  // The wallet signed in with is a Solana one, so it can only be watched while Solana is chosen.
  const canWatchOwn = solana && ownWallet !== null && !watched.includes(ownWallet);

  return (
    <Modal open={open} onClose={onClose} title="Add a wallet">
      <p className="text-sm leading-relaxed text-muted-foreground">Add the wallet you trade with, or one you wish to track. The CoTrader reads its trades and tells you when your rules are met. It only reads: it can never move anything.</p>

      <div className="flex flex-col gap-2">
        <h3 className="text-xs font-bold text-muted-foreground">Chain</h3>
        <div role="group" aria-label="Chain" className="flex flex-wrap gap-1.5">
          {LIVE_CHAINS.map((c) => (
            <button
              key={c.id}
              type="button"
              aria-pressed={c.id === chain}
              disabled={busy}
              onClick={() => {
                setChain(c.id);
                setAddress("");
                setError(null);
                setChoosing(false);
              }}
              className={cn(
                "inline-flex items-center gap-1.5 border px-2.5 py-1 text-xs font-bold transition-colors disabled:opacity-60",
                c.id === chain ? "border-primary bg-primary/10 text-primary" : "border-border text-muted-foreground hover:border-primary hover:text-foreground",
              )}
            >
              <ChainIcon chain={c.id} className="size-3.5" />
              {c.label}
            </button>
          ))}
        </div>
        <p className="text-xs text-muted-foreground">
          Coming soon: {SOON_CHAINS.map((c) => (c.note ? `${c.label} (${c.note})` : c.label)).join(" · ")}
        </p>
      </div>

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
              Free to sign. Proves the wallet is yours.
            </p>
            <a href={DOC_PAGES.safety} target="_blank" rel="noopener noreferrer" className="mx-auto inline-flex items-center gap-1.5 text-xs text-muted-foreground underline underline-offset-4 transition-colors hover:text-foreground">
              Is this safe? Read the docs <ExternalLink className="size-3" aria-hidden />
              <span className="sr-only">(opens in a new tab)</span>
            </a>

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
        ) : (
          <p className="text-xs leading-relaxed text-muted-foreground">
            Connecting a wallet isn’t available on {chainOf(chain).label} yet. Watch one by its address below — you get the same alerts for its trades.
          </p>
        )}
      </div>

      <div className="flex flex-col gap-3 border-t border-border pt-4">
        {canWatchOwn && (
          <button type="button" disabled={busy} onClick={() => void run(() => post({}))} className="w-fit text-sm font-bold underline underline-offset-4 hover:text-primary disabled:opacity-60">
            Watch the wallet I signed in with ({shortMint(ownWallet)})
          </button>
        )}
        <button type="button" onClick={() => setByAddress((v) => !v)} aria-expanded={byAddress} className="w-fit text-sm text-muted-foreground underline underline-offset-4 transition-colors hover:text-foreground">
          Watch without signing
        </button>
        {byAddress && (
          <form
            className="flex flex-col gap-2"
            onSubmit={(e) => {
              e.preventDefault();
              if (address.trim()) void run(() => post({ wallet: address.trim(), chain }));
            }}
          >
            <p className="text-xs leading-relaxed text-muted-foreground">No wallet extension needed. Paste the address and you get the same alerts for its trades.</p>
            {/* The box and the button meet with no gap, as in Replay's forms: the box has its bottom-left corner cut, the button its top-right. */}
            <div className="flex">
              <div className="cut-bl h-11 min-w-0 flex-1">
                <Input value={address} onChange={(e) => setAddress(e.target.value)} placeholder={`${chainOf(chain).label} wallet address`} aria-label="Wallet address" autoFocus className="h-full w-full rounded-none border-0 bg-transparent px-3 text-sm shadow-none focus-visible:ring-0" />
              </div>
              <Button type="submit" disabled={busy || !address.trim()} className="cut-tr cut-primary h-11 shrink-0 gap-2 rounded-none border-0 px-5 text-sm font-bold text-primary-foreground">
                {busy && <MarkLoader className="size-4" />}
                Watch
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
