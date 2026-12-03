"use client";

import { useExportWallet, useImportWallet } from "@privy-io/react-auth/solana";
import { Download, KeyRound, Upload } from "lucide-react";
import { useEffect, useRef, useState } from "react";
import { Pill, Section } from "@/components/kit/kit";
import { Modal } from "@/components/kit/Modal";
import { WalletAvatar } from "@/components/kit/WalletAvatar";
import { MarkLoader } from "@/components/MarkLoader";
import { useSigningWallet } from "@/components/SigningWalletProvider";
import { Input } from "@/components/ui/input";
import { shortMint } from "@/lib/format.ts";
import { rememberOwnWallet } from "@/lib/ownWallets.ts";
import { nextConnectedName, REPLAY_WALLET_NAME } from "@/lib/watch/name.ts";
import { toBase64 } from "@/lib/wallet/standard.ts";

const link = "inline-flex h-11 items-center px-3 text-sm font-bold underline underline-offset-4 hover:text-primary";

/** Privy's errors when the person closes its window: nothing went wrong, so nothing is shown. */
const closed = (e: unknown) => e instanceof Error && /exit|closed|cancel/i.test(e.message);

/**
 * The private keys of the wallets Privy holds for an email or Google login. Export opens Privy's own window, on Privy's domain, where the person copies the key: this page
 * never sees it. Import takes the private key of a Solana wallet the person already has; Privy encrypts it in the browser before it leaves, and it is not kept here. An
 * imported wallet signs like the Replay wallet and is watched straight away, once it has signed the watch message. Mounted only inside PrivyProvider, for a Privy login.
 */
export function WalletKeys() {
  const { replayAddress, importedSigners, signerFor } = useSigningWallet();
  const { exportWallet } = useExportWallet();
  const { importWallet } = useImportWallet();
  const [importing, setImporting] = useState(false);
  const [key, setKey] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  // The latest lookup: a wallet just imported is listed by Privy a moment later, and the watch step waits for it here.
  const signers = useRef(signerFor);
  useEffect(() => {
    signers.current = signerFor;
  });

  const wallets = [...(replayAddress ? [{ address: replayAddress, imported: false }] : []), ...importedSigners.map((s) => ({ address: s.address, imported: true }))];

  async function exportKey(address: string) {
    setNotice(null);
    try {
      await exportWallet({ address });
    } catch (e) {
      if (!closed(e)) setNotice("Privy couldn't open your key. Try again in a moment.");
    }
  }

  async function submit() {
    const privateKey = key.trim();
    setKey("");
    if (!privateKey) return;
    setBusy(true);
    setError(null);
    let address: string;
    try {
      address = (await importWallet({ privateKey })).address;
    } catch (e) {
      setBusy(false);
      if (closed(e)) return;
      const already = e instanceof Error && /already/i.test(e.message);
      setError(already ? "That wallet is already on your account." : "That key couldn't be imported. Check it is a Solana private key, then try again.");
      return;
    }
    rememberOwnWallet(address);
    const watched = await watch(address);
    setBusy(false);
    setImporting(false);
    setNotice(watched ? "Wallet imported. It is on your Wallets screen and can sign trades." : "Wallet imported, but it isn't watched yet. Add it from the Wallets screen.");
  }

  /** Watches a wallet just imported, as one you connect is: it signs the watch message, and is named "My wallet" after the others. True when it is watched. */
  async function watch(address: string): Promise<boolean> {
    try {
      let signer = signers.current(address);
      for (let i = 0; !signer && i < 40; i++) {
        await new Promise((r) => setTimeout(r, 250));
        signer = signers.current(address);
      }
      if (!signer?.signMessage) return false;
      const list = (await (await fetch("/api/watch", { cache: "no-store" })).json().catch(() => null)) as { watches?: { name?: string; wallet: string }[] } | null;
      const watches = list?.watches ?? [];
      if (watches.some((w) => w.wallet === address)) return true;
      const challenge = await fetch("/api/auth/challenge", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ address, purpose: "watch" }) });
      const { message } = ((await challenge.json().catch(() => ({}))) as { message?: string });
      if (!challenge.ok || !message) return false;
      const signature = toBase64(await signer.signMessage(new TextEncoder().encode(message)));
      const res = await fetch("/api/watch", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ message, signature, name: nextConnectedName(watches.map((w) => w.name ?? "")) }) });
      return res.ok;
    } catch {
      return false;
    }
  }

  return (
    <Section
      title="Wallet keys"
      icon={KeyRound}
      action={
        <button type="button" onClick={() => { setError(null); setImporting(true); }} className="cut-btn inline-flex h-9 items-center gap-2 px-4 text-sm font-bold">
          <Download className="size-4" aria-hidden /> Import
        </button>
      }
    >
      <ul className="flex flex-col divide-y divide-border/60">
        {wallets.length === 0 && <li className="p-4 text-sm text-muted-foreground">Your wallet is being set up. It appears here in a moment.</li>}
        {wallets.map((w) => (
          <li key={w.address} className="flex items-center justify-between gap-4 px-4 py-3">
            <div className="flex min-w-0 items-center gap-3">
              <WalletAvatar address={w.address} size={32} />
              <div className="flex min-w-0 flex-col">
                <span className="flex items-center gap-2 text-sm font-bold">
                  {w.imported ? "Imported wallet" : REPLAY_WALLET_NAME} {w.imported && <Pill tone="muted">Imported</Pill>}
                </span>
                <span className="truncate text-xs text-muted-foreground">{shortMint(w.address)}</span>
              </div>
            </div>
            <button type="button" onClick={() => void exportKey(w.address)} className="inline-flex h-9 shrink-0 items-center gap-2 text-sm font-bold text-primary underline-offset-4 hover:underline">
              <Upload className="size-4" aria-hidden /> Export key
            </button>
          </li>
        ))}
      </ul>
      <p className="border-t border-border/60 px-4 py-3 text-xs leading-relaxed text-muted-foreground">
        {notice ?? "Export shows a wallet's private key in Privy's own window, so you can use the wallet in Phantom or Solflare. Anyone with the key controls the wallet: keep it to yourself."}
      </p>

      <Modal open={importing} onClose={() => !busy && setImporting(false)} title="Import a wallet" className="sm:max-w-md">
        <form
          className="flex flex-col gap-4"
          onSubmit={(e) => {
            e.preventDefault();
            void submit();
          }}
        >
          <p className="text-sm leading-relaxed text-muted-foreground">Paste the private key of a Solana wallet you already have, as Phantom or Solflare exports it. Privy encrypts it before it leaves your browser; Replay never keeps it.</p>
          <label className="flex flex-col gap-2">
            <span className="text-sm font-bold">Private key</span>
            <Input type="password" value={key} onChange={(e) => setKey(e.target.value)} autoComplete="off" spellCheck={false} autoCorrect="off" autoCapitalize="off" disabled={busy} className="h-11 rounded-none px-3 text-sm" />
          </label>
          {error && <p role="alert" className="border border-destructive/50 bg-destructive/10 px-3 py-2 text-sm font-bold">{error}</p>}
          <div className="flex flex-wrap items-center justify-end gap-3">
            <button type="button" onClick={() => setImporting(false)} disabled={busy} className={link}>Cancel</button>
            <button type="submit" disabled={busy || !key.trim()} className="cut-btn cut-btn-solid inline-flex h-11 items-center gap-2 px-6 text-sm font-bold disabled:opacity-60">
              {busy ? <MarkLoader className="size-4" /> : <Download className="size-4" aria-hidden />} Import wallet
            </button>
          </div>
        </form>
      </Modal>
    </Section>
  );
}
