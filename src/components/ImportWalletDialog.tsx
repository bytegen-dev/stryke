"use client";

import { KeyRound, Wallet } from "lucide-react";
import { useState } from "react";
import { Modal } from "@/components/kit/Modal";
import { MarkLoader } from "@/components/MarkLoader";
import { useWallets } from "@/components/useWallets";
import { shortMint } from "@/lib/format.ts";
import { WalletCancelled, type WalletOption } from "@/lib/wallet/standard.ts";
import type { PublicWatch } from "@/lib/watch/public.ts";

export function ImportWalletDialog({ watch, open, onClose, onImported }: { watch: PublicWatch; open: boolean; onClose: () => void; onImported: () => void }) {
  const { wallets, refresh } = useWallets();
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function importWith(wallet: WalletOption) {
    setBusy(true);
    setError(null);
    let message = "";
    try {
      const signed = await wallet.signIn(async (address) => {
        if (address !== watch.wallet) throw new Error(`That wallet doesn't match ${shortMint(watch.wallet)}. Choose the wallet you want to import.`);
        const response = await fetch("/api/auth/challenge", {
          method: "POST",
          headers: { "content-type": "application/json" },
          body: JSON.stringify({ address, purpose: "import" }),
        });
        const body = (await response.json().catch(() => null)) as { message?: unknown; error?: unknown } | null;
        if (!response.ok || typeof body?.message !== "string") throw new Error(typeof body?.error === "string" ? body.error : "Couldn't start wallet import.");
        message = body.message;
        return message;
      });
      if (signed.address !== watch.wallet) throw new Error("The signed wallet doesn't match this watch.");

      const response = await fetch("/api/watch/import", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ id: watch.id, message, signature: signed.signature }),
      });
      const body = (await response.json().catch(() => null)) as { error?: unknown } | null;
      if (!response.ok) throw new Error(typeof body?.error === "string" ? body.error : "Couldn't import this wallet.");
      onImported();
      onClose();
    } catch (cause) {
      setError(cause instanceof WalletCancelled ? "Signing was cancelled. This wallet is still read-only." : cause instanceof Error ? cause.message : "Couldn't import this wallet.");
    } finally {
      setBusy(false);
    }
  }

  return (
    <Modal open={open} onClose={() => !busy && onClose()} title="Import wallet">
      <div className="flex flex-col gap-4">
        <p className="text-sm leading-relaxed text-muted-foreground">
          Sign a one-time message to prove you control <span className="font-bold text-foreground">{watch.name || shortMint(watch.wallet)}</span>. This unlocks transfer and CoTrader actions for this wallet.
        </p>
        <p className="border border-border bg-secondary/50 px-3 py-2.5 text-xs leading-relaxed text-muted-foreground">
          The message cannot move funds or authorize future transactions. Your wallet must connect and approve every transfer or trade.
        </p>
        <div className="flex flex-col gap-2">
          <div className="flex items-center justify-between gap-3">
            <h3 className="text-xs font-bold text-muted-foreground">Choose the wallet that matches {shortMint(watch.wallet)}</h3>
            <button type="button" onClick={() => { refresh(); setError(null); }} disabled={busy} className="text-xs font-bold text-muted-foreground underline underline-offset-4 hover:text-foreground disabled:opacity-50">
              Refresh
            </button>
          </div>
          {wallets.length === 0 ? (
            <p className="border border-border px-3 py-3 text-sm text-muted-foreground">No Solana wallet found in this browser. Install or open your wallet here, then refresh.</p>
          ) : (
            <div className="flex flex-col gap-1">
              {wallets.map((wallet) => (
                <button key={wallet.id} type="button" onClick={() => void importWith(wallet)} disabled={busy} className="flex min-h-11 items-center gap-2.5 border border-border px-3 text-left text-sm font-bold transition-colors hover:border-primary/50 hover:bg-secondary disabled:opacity-60">
                  {busy ? <MarkLoader className="size-4 text-primary" /> : <KeyRound className="size-4 text-primary" aria-hidden />}
                  <span className="flex-1">{wallet.label}</span>
                  <Wallet className="size-4 text-muted-foreground" aria-hidden />
                </button>
              ))}
            </div>
          )}
        </div>
        {error && <p role="alert" className="border border-destructive/50 bg-destructive/10 px-3.5 py-3 text-sm font-bold">{error}</p>}
        <div className="flex justify-end">
          <button type="button" onClick={onClose} disabled={busy} className="inline-flex h-10 items-center px-3 text-sm font-bold underline underline-offset-4 hover:text-primary disabled:opacity-50">
            Cancel
          </button>
        </div>
      </div>
    </Modal>
  );
}
