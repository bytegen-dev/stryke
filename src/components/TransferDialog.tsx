"use client";

import Image from "next/image";
import { Check, ChevronDown, ExternalLink, Wallet } from "lucide-react";
import { useEffect, useState } from "react";
import { Modal } from "@/components/kit/Modal";
import { MarkLoader } from "@/components/MarkLoader";
import { useSigningWallet } from "@/components/SigningWalletProvider";
import { Input } from "@/components/ui/input";
import { Popover, PopoverContent, PopoverTrigger } from "@/components/ui/popover";
import { useWallets } from "@/components/useWallets";
import { isAddressFor } from "@/lib/chain/chains.ts";
import { shortMint } from "@/lib/format.ts";
import { buildTransferTx } from "@/lib/wallet/transfer.ts";
import { tokenBalance } from "@/lib/wallet/swap.ts";
import { cn } from "@/lib/utils";

const fmtAmount = (n: number): string => (n >= 1000 ? n.toLocaleString("en-US", { maximumFractionDigits: 2 }) : n >= 1 ? n.toFixed(4).replace(/\.?0+$/, "") : n.toPrecision(3).replace(/\.?0+$/, ""));

/**
 * Sending a token the wallet holds to another address. The person types where and how much, checks the address, and approves one transaction in their own wallet. A send cannot
 * be undone, so the address is shown back to them and has to be confirmed.
 */
export interface TransferToken {
  /** The token mint, or an empty string for SOL itself. */
  mint: string;
  symbol: string;
  name: string;
}

/** SOL itself, which has no mint. */
export const SOL_TOKEN: TransferToken = { mint: "", symbol: "SOL", name: "Solana" };

/** SOL kept back when all of it is sent, for the network fee. */
const FEE_RESERVE = 0.005;

/** The SOL a wallet holds, in SOL. */
async function solBalance(owner: string): Promise<number> {
  const res = await fetch("/api/wallet/solana-rpc", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ jsonrpc: "2.0", id: 1, method: "getBalance", params: [owner, { commitment: "confirmed" }] }), cache: "no-store" });
  const j = (await res.json().catch(() => ({}))) as { result?: { value?: number } };
  if (!res.ok || typeof j.result?.value !== "number") throw new Error("Your balance couldn't be read. Try again.");
  return j.result.value / 1e9;
}

export function TransferDialog({ open, onClose, onDone, target: first, choices }: { open: boolean; onClose: () => void; onDone: () => void; target: TransferToken & { wallet: string }; /** Other tokens the wallet holds, to choose between in the dialog. */ choices?: TransferToken[] }) {
  const [picked, setPicked] = useState<TransferToken | null>(null);
  const [pickOpen, setPickOpen] = useState(false);
  const target = { ...first, ...(picked ?? {}) };
  const { liveSigner: signer, isReplayWallet, connect, disconnect } = useSigningWallet();
  const { wallets } = useWallets();
  const [to, setTo] = useState("");
  const [amount, setAmount] = useState("");
  const [have, setHave] = useState<{ balance: number; decimals: number } | null>(null);
  const [checked, setChecked] = useState(false);
  const [busy, setBusy] = useState(false);
  const [done, setDone] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  const right = Boolean(signer && signer.address === target.wallet);
  const label = target.symbol || target.name || shortMint(target.mint);
  const choose = (t: TransferToken) => {
    setPicked(t);
    setHave(null);
    setAmount("");
    setPickOpen(false);
  };

  useEffect(() => {
    if (!open || !right || !signer) return;
    let alive = true;
    (target.mint === "" ? solBalance(signer.address).then((balance) => ({ balance, decimals: 9 })) : tokenBalance(signer.address, target.mint))
      .then((t) => alive && setHave(t))
      .catch((e) => alive && setError(e instanceof Error ? e.message : "Your balance couldn't be read."));
    return () => {
      alive = false;
    };
  }, [open, right, signer, target.mint]);

  const value = amount.trim() === "" ? NaN : Number(amount);
  const addressOk = isAddressFor("solana", to.trim());
  const toSelf = signer?.address === to.trim();
  const tooMuch = have !== null && value > have.balance;
  const ready = right && have !== null && value > 0 && !tooMuch && addressOk && !toSelf && checked;

  async function send() {
    if (!signer || !have || !ready) return;
    setBusy(true);
    setError(null);
    try {
      const tx = await buildTransferTx({ from: signer.address, to: to.trim(), amount: value, mint: target.mint || undefined, decimals: have.decimals });
      setDone(await signer.signAndSendTransaction(tx));
      onDone();
    } catch (e) {
      const m = e instanceof Error ? e.message : "";
      setError(/reject|declin|denied|cancel/i.test(m) ? "You declined it in your wallet, so nothing was sent." : m && m.length < 160 ? m : "The transfer couldn't be completed. Nothing was sent unless your wallet says so.");
    } finally {
      setBusy(false);
    }
  }

  return (
    <Modal open={open} onClose={onClose} title={done ? "Transfer sent" : `Transfer ${label}`} className="sm:max-w-lg">
      {done ? (
        <div className="flex flex-col gap-4">
          <p className="flex items-center gap-2 text-sm font-bold"><Check className="size-4 text-primary" aria-hidden /> Your wallet approved it and sent it to the network.</p>
          <a href={`https://solscan.io/tx/${done}`} target="_blank" rel="noopener noreferrer" className="inline-flex w-fit items-center gap-1.5 text-sm font-bold text-primary underline underline-offset-4">
            See it on Solscan <ExternalLink className="size-4" aria-hidden />
          </a>
          <div className="flex justify-end">
            <button type="button" onClick={onClose} className="cut-btn cut-btn-solid inline-flex h-11 items-center px-6 text-sm font-bold">Done</button>
          </div>
        </div>
      ) : (
        <div className="flex flex-col gap-5">
          <p className="text-sm leading-relaxed text-muted-foreground">Send {label} from {shortMint(target.wallet)} to another address. Your wallet shows the transfer and asks you to approve it. A transfer cannot be undone.</p>
          <div className={cn("flex flex-col gap-2 border p-3", right ? "border-primary/30 bg-primary/5" : "border-border")}>
            {right ? (
              <div className="flex items-center justify-between gap-3 text-sm">
                <span className="flex items-center gap-2"><Check className="size-4 text-primary" aria-hidden /> Sending from <strong className="font-mono">{shortMint(target.wallet)}</strong></span>
                {isReplayWallet ? <span className="text-xs text-muted-foreground">Your Replay wallet</span> : <button type="button" onClick={disconnect} className="text-xs text-muted-foreground underline underline-offset-4 hover:text-foreground">Disconnect</button>}
              </div>
            ) : (
              <>
                <p className="text-sm font-bold">Connect {shortMint(target.wallet)} to continue.</p>
                {signer && <p className="text-xs text-muted-foreground">Connected now: {shortMint(signer.address)}, which is not that wallet.</p>}
                {wallets.length === 0 ? <p className="text-xs text-muted-foreground">No Solana wallet found in this browser.</p> : wallets.map((w) => (
                  <button key={w.id} type="button" onClick={() => void connect(w).catch((e) => setError(e instanceof Error ? e.message : "The wallet couldn't connect."))} className="flex h-9 items-center gap-2 border border-border px-3 text-left text-sm font-bold transition-colors hover:border-primary/50">
                    {w.icon ? <Image src={w.icon} alt="" width={20} height={20} unoptimized className="size-5" /> : <Wallet className="size-4" aria-hidden />}
                    {w.label}
                  </button>
                ))}
              </>
            )}
          </div>
          {right && (
            <>
              {choices && choices.length > 0 && (
                <div className="flex flex-col gap-2">
                  <span className="text-sm font-bold">Token</span>
                  <Popover open={pickOpen} onOpenChange={setPickOpen}>
                    <PopoverTrigger asChild>
                      <button type="button" aria-haspopup="listbox" aria-expanded={pickOpen} className="flex h-11 w-full items-center justify-between gap-2 border border-input px-3 text-sm font-bold transition-colors hover:border-primary">
                        <span className="truncate">{label}</span>
                        <ChevronDown className={cn("size-4 shrink-0 text-muted-foreground transition-transform", pickOpen && "rotate-180")} aria-hidden />
                      </button>
                    </PopoverTrigger>
                    <PopoverContent align="start" className="max-h-64 w-(--radix-popover-trigger-width) overflow-y-auto p-1 [scrollbar-width:none] [&::-webkit-scrollbar]:hidden">
                      {[SOL_TOKEN, ...choices].map((t) => (
                        <button key={t.mint || "sol"} type="button" role="option" aria-selected={t.mint === target.mint} onClick={() => choose(t)} className={cn("flex w-full items-center justify-between gap-2 px-2.5 py-2 text-left text-sm font-bold transition-colors hover:bg-secondary", t.mint === target.mint && "text-primary")}>
                          <span className="truncate">{t.symbol || t.name || shortMint(t.mint)}</span>
                          {t.name && t.symbol && <span className="truncate text-xs font-normal text-muted-foreground">{t.name}</span>}
                        </button>
                      ))}
                    </PopoverContent>
                  </Popover>
                </div>
              )}
              <label className="flex flex-col gap-2">
                <span className="text-sm font-bold">Send to</span>
                <Input value={to} onChange={(e) => { setTo(e.target.value); setChecked(false); }} placeholder="A Solana wallet address" autoComplete="off" spellCheck={false} aria-label="Recipient address" className="h-11 rounded-none px-3 font-mono text-sm" />
                {to.trim() !== "" && !addressOk && <span role="alert" className="text-xs font-bold text-destructive">That isn&apos;t a Solana address.</span>}
                {toSelf && <span role="alert" className="text-xs font-bold text-destructive">That is the wallet you are sending from.</span>}
              </label>
              <label className="flex flex-col gap-2">
                <span className="flex items-baseline justify-between gap-3 text-sm font-bold">
                  Amount of {label}
                  <span className="text-xs font-normal text-muted-foreground">{have === null ? "Reading your balance" : `You have ${fmtAmount(have.balance)}`}</span>
                </span>
                <div className="flex h-11">
                  <Input inputMode="decimal" value={amount} onChange={(e) => setAmount(e.target.value)} placeholder="0" aria-label="Amount" className="h-full min-w-0 flex-1 rounded-none px-3 text-right text-sm tabular-nums" />
                  <button type="button" disabled={have === null} onClick={() => have && setAmount(String(target.mint === "" ? Math.max(0, have.balance - FEE_RESERVE) : have.balance))} className="grid min-w-16 place-items-center border border-l-0 border-input bg-background/60 px-3 text-xs font-bold text-muted-foreground transition-colors hover:text-foreground disabled:opacity-50">Max</button>
                </div>
                {tooMuch && <span role="alert" className="text-xs font-bold text-destructive">That is more than the wallet holds.</span>}
              </label>
              {addressOk && !toSelf && (
                <label className="flex items-start gap-2.5 text-sm leading-relaxed">
                  <input type="checkbox" checked={checked} onChange={(e) => setChecked(e.target.checked)} className="mt-0.5 size-4 shrink-0 accent-primary" />
                  <span>I checked that <strong className="font-mono">{shortMint(to.trim())}</strong> is the right address. Sent tokens cannot be taken back.</span>
                </label>
              )}
            </>
          )}
          {error && <p role="alert" className="border border-destructive/50 bg-destructive/10 px-3 py-2 text-sm font-bold">{error}</p>}
          <div className="flex flex-wrap items-center justify-end gap-3 pt-1">
            <button type="button" onClick={onClose} className="inline-flex h-11 items-center px-3 text-sm font-bold underline underline-offset-4 hover:text-primary">Cancel</button>
            <button type="button" onClick={() => void send()} disabled={!ready || busy} className="cut-btn cut-btn-solid inline-flex h-11 items-center gap-2 px-6 text-sm font-bold disabled:opacity-50">
              {busy && <MarkLoader className="size-4" />} {busy ? "Waiting for your wallet" : "Approve in your wallet"}
            </button>
          </div>
        </div>
      )}
    </Modal>
  );
}
