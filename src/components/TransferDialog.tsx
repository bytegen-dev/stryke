"use client";

import Image from "next/image";
import { BookUser, Check, ChevronDown, ExternalLink, Ghost, LockKeyhole, Plus, QrCode, Wallet, X } from "lucide-react";
import { useEffect, useRef, useState } from "react";
import { DepositContent } from "@/components/DepositDialog";
import { Modal } from "@/components/kit/Modal";
import { SmoothHeight } from "@/components/kit/SmoothHeight";
import { MarkLoader } from "@/components/MarkLoader";
import { useSigningWallet } from "@/components/SigningWalletProvider";
import { Input } from "@/components/ui/input";
import { Popover, PopoverContent, PopoverTrigger } from "@/components/ui/popover";
import { useDepositWallets } from "@/components/useDepositWallets";
import { useWallets } from "@/components/useWallets";
import { isAddressFor } from "@/lib/chain/chains.ts";
import { shortMint } from "@/lib/format.ts";
import { readHoldings } from "@/lib/wallet/holdings.ts";
import { useTokenBriefs } from "@/components/useTokenBriefs";
import { toBaseUnits } from "@/lib/wallet/units.ts";
import { buildTransferBatchTx } from "@/lib/wallet/transfer.ts";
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

/** USDC, the one token whose network fee can be covered for a wallet with no SOL. */
const USDC_MINT = "EPjFWdd5AufqSSqeM2qN1xzybapC8G4wEGGkZwyTDt1v";
/** Below this much SOL a wallet cannot be counted on to pay a token transfer's fee (and the rent of a recipient's new token account). */
const LOW_SOL = 0.003;

const toBytes = (b64: string) => Uint8Array.from(atob(b64), (c) => c.charCodeAt(0));
const toBase64 = (bytes: Uint8Array) => btoa(String.fromCharCode(...bytes));

/** SOL kept back when all of it is sent, for the network fee. */
const FEE_RESERVE = 0.005;

/** The SOL a wallet holds, in SOL. */
async function solBalance(owner: string): Promise<number> {
  const res = await fetch("/api/wallet/solana-rpc", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ jsonrpc: "2.0", id: 1, method: "getBalance", params: [owner, { commitment: "confirmed" }] }), cache: "no-store" });
  const j = (await res.json().catch(() => ({}))) as { result?: { value?: number } };
  if (!res.ok || typeof j.result?.value !== "number") throw new Error("Your balance couldn't be read. Try again.");
  return j.result.value / 1e9;
}

export function TransferDialog({ open, onClose, onDone, target: first, pick = false, saved = [] }: { open: boolean; onClose: () => void; onDone: () => void; target: TransferToken & { wallet: string }; /** Offer a choice between the tokens the wallet holds (read from the chain). */ pick?: boolean; /** The person's other wallets, to pick a recipient from. */ saved?: { wallet: string; label: string }[] }) {
  const [picked, setPicked] = useState<TransferToken | null>(null);
  const [pickOpen, setPickOpen] = useState(false);
  const [feeCovered, setFeeCovered] = useState(false);
  /** The person chose to have the fee covered instead of adding SOL. */
  const [cover, setCover] = useState(false);
  const [depositing, setDepositing] = useState(false);
  const depositWallets = useDepositWallets();
  const [sol, setSol] = useState<number | null>(null);
  const [held, setHeld] = useState<{ mint: string; amount: number }[]>([]);
  const briefs = useTokenBriefs(held.map((h) => h.mint));
  const choices: TransferToken[] = pick ? held.map((h) => ({ mint: h.mint, symbol: briefs[h.mint]?.symbol ?? "", name: briefs[h.mint]?.name ?? "" })) : [];
  const target = { ...first, ...(picked ?? {}) };
  const { liveSigner, signerFor, replayAddress, connect, disconnect } = useSigningWallet();
  // The wallet being sent from signs, whichever other wallet is connected too.
  const signer = signerFor(first.wallet) ?? liveSigner;
  const isReplayWallet = signer !== null && signer.address === replayAddress;
  const { wallets } = useWallets();
  const [rows, setRows] = useState<{ id: number; to: string; amount: string }[]>([{ id: 1, to: "", amount: "" }]);
  const nextId = useRef(2);
  const update = (id: number, patch: Partial<{ to: string; amount: string }>) => {
    setRows((r) => r.map((x) => (x.id === id ? { ...x, ...patch } : x)));
    if ("to" in patch) setChecked(false);
  };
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
    setRows((r) => r.map((x) => ({ ...x, amount: "" })));
    setPickOpen(false);
  };

  // The tokens the wallet holds, for the picker (a failure just leaves SOL on its own).
  useEffect(() => {
    if (!open || !right || !signer || !pick) return;
    let alive = true;
    readHoldings(signer.address)
      .then((list) => alive && setHeld(list))
      .catch(() => {});
    return () => {
      alive = false;
    };
  }, [open, right, signer, pick]);

  // Whether fees can be covered at all, and how much SOL the wallet has for them.
  useEffect(() => {
    if (!open || !right || !signer) return;
    let alive = true;
    fetch("/api/wallet/ghost", { cache: "no-store" })
      .then((r) => r.json())
      .then((j: { enabled?: boolean }) => alive && setFeeCovered(j.enabled === true))
      .catch(() => {});
    solBalance(signer.address)
      .then((n) => alive && setSol(n))
      .catch(() => {});
    return () => {
      alive = false;
    };
  }, [open, right, signer]);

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

  const MAX_ROWS = 5;
  const amounts = rows.map((r) => (r.amount.trim() === "" ? NaN : Number(r.amount)));
  const total = amounts.reduce((sum, v) => sum + (v > 0 ? v : 0), 0);
  const addresses = rows.map((r) => r.to.trim());
  const entered = addresses.filter(Boolean);
  const duplicates = new Set(entered).size !== entered.length;
  const toSelf = addresses.some((a) => a !== "" && a === signer?.address);
  const rowsOk = rows.every((r, i) => isAddressFor("solana", addresses[i]) && amounts[i] > 0);
  const tooMuch = have !== null && total > have.balance;
  const lowSol = sol !== null && sol < LOW_SOL;
  /** Having the fee covered can be offered: it is turned on, and this is the Replay wallet sending USDC to one wallet, able to sign a message and a transfer. */
  const canCover = feeCovered && isReplayWallet && lowSol && target.mint === USDC_MINT && rows.length === 1 && typeof signer?.signTransaction === "function" && typeof signer?.signMessage === "function";
  const sponsored = canCover && cover;
  const needsSol = target.mint !== "" && lowSol && !sponsored;
  const ready = right && have !== null && !needsSol && rowsOk && !duplicates && !toSelf && !tooMuch && checked;
  /** What the other rows leave of the balance, for the Max button on one row. */
  const maxFor = (id: number) => {
    if (!have) return "";
    const others = rows.reduce((sum, r, i) => sum + (r.id !== id && amounts[i] > 0 ? amounts[i] : 0), 0);
    const room = have.balance - others - (target.mint === "" ? FEE_RESERVE : 0);
    return room > 0 ? String(Number(room.toFixed(have.decimals))) : "";
  };

  async function send() {
    if (!signer || !have || !ready) return;
    setBusy(true);
    setError(null);
    try {
      if (sponsored && signer.signTransaction && signer.signMessage) {
        // The fee is covered. The wallet first signs a message asking for it (nothing is sent), then signs a transfer that someone else pays for and sends.
        const amount = toBaseUnits(rows[0].amount, have.decimals);
        if (!amount) throw new Error("That amount isn't valid.");
        const ask = await fetch("/api/auth/challenge", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ address: signer.address, purpose: "sponsor" }) });
        const challenge = (await ask.json().catch(() => null)) as { message?: string; error?: string } | null;
        if (!ask.ok || !challenge?.message) throw new Error(challenge?.error ?? "The fee couldn't be covered for this transfer.");
        const signature = toBase64(await signer.signMessage(new TextEncoder().encode(challenge.message)));
        const prep = await fetch("/api/wallet/ghost/prepare", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ message: challenge.message, signature, to: addresses[0], mint: target.mint, amount }) });
        const prepared = (await prep.json().catch(() => null)) as { transaction?: string; ticket?: string; error?: string } | null;
        if (!prep.ok || !prepared?.transaction || !prepared.ticket) throw new Error(prepared?.error ?? "The fee couldn't be covered for this transfer.");
        const signed = await signer.signTransaction(toBytes(prepared.transaction));
        const sent = await fetch("/api/wallet/ghost/submit", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ transaction: toBase64(signed), ticket: prepared.ticket }) });
        const out = (await sent.json().catch(() => null)) as { signature?: string; error?: string } | null;
        if (!sent.ok || !out?.signature) throw new Error(out?.error ?? "The transfer couldn't be sent.");
        setDone(out.signature);
        onDone();
        return;
      }
      const tx = await buildTransferBatchTx({ from: signer.address, recipients: rows.map((r, i) => ({ to: addresses[i], amount: amounts[i] })), mint: target.mint || undefined, decimals: have.decimals });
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
    // Depositing takes the dialog's place and going back brings the transfer back as it was (what was typed is kept above, in this component): one dialog, one backdrop.
    <Modal open={open} onClose={depositing ? () => setDepositing(false) : onClose} title={depositing ? "Deposit to your wallet" : done ? "Transfer sent" : `Transfer ${label}`} className={cn("sm:transition-[max-width] sm:data-[state=open]:duration-300", depositing ? "sm:max-w-sm" : "sm:max-w-lg")}>
      <SmoothHeight>
      {depositing ? (
        <div key="deposit" className="flex animate-in flex-col gap-4 fade-in-0 slide-in-from-right-3 duration-300 motion-reduce:animate-none">
          <DepositContent wallets={depositWallets} initial={signer?.address ?? first.wallet} />
          <button type="button" onClick={() => setDepositing(false)} className="w-fit text-sm font-bold underline underline-offset-4 hover:text-primary">Back to the transfer</button>
        </div>
      ) : done ? (
        <div key="done" className="flex flex-col gap-4 animate-in fade-in-0 slide-in-from-left-3 duration-300 motion-reduce:animate-none">
          <p className="flex items-center gap-2 text-sm font-bold"><Check className="size-4 text-primary" aria-hidden /> Your wallet approved it and sent it to the network.</p>
          <a href={`https://solscan.io/tx/${done}`} target="_blank" rel="noopener noreferrer" className="inline-flex w-fit items-center gap-1.5 text-sm font-bold text-primary underline underline-offset-4">
            See it on Solscan <ExternalLink className="size-4" aria-hidden />
          </a>
          <div className="flex justify-end">
            <button type="button" onClick={onClose} className="cut-btn cut-btn-solid inline-flex h-11 items-center px-6 text-sm font-bold">Done</button>
          </div>
        </div>
      ) : (
        <div key="form" className="flex flex-col gap-5 animate-in fade-in-0 slide-in-from-left-3 duration-300 motion-reduce:animate-none">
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
              {pick && (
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
              <div className="flex flex-col gap-3">
                <div className="flex items-baseline justify-between gap-3">
                  <span className="text-sm font-bold">Send to</span>
                  <span className="text-xs text-muted-foreground">{have === null ? "Reading your balance" : `You have ${fmtAmount(have.balance)} ${label}`}</span>
                </div>
                {rows.map((r, i) => {
                  const bad = addresses[i] !== "" && !isAddressFor("solana", addresses[i]);
                  const others = saved.filter((w) => w.wallet !== signer?.address);
                  return (
                    <div key={r.id} className="flex flex-col gap-2 border border-border p-3">
                      <div className="flex items-center justify-between gap-3">
                        <span className="text-xs font-bold text-muted-foreground">Wallet {i + 1}</span>
                        {rows.length > 1 && (
                          <button type="button" onClick={() => setRows((x) => x.filter((y) => y.id !== r.id))} aria-label={`Remove wallet ${i + 1}`} className="text-muted-foreground transition-colors hover:text-foreground">
                            <X className="size-4" aria-hidden />
                          </button>
                        )}
                      </div>
                      <div className="flex h-11">
                        <Input value={r.to} onChange={(e) => update(r.id, { to: e.target.value })} placeholder="A Solana wallet address" autoComplete="off" spellCheck={false} aria-label={`Wallet ${i + 1} address`} className="h-full min-w-0 flex-1 rounded-none px-3 font-mono text-sm" />
                        {others.length > 0 && (
                          <Popover>
                            <PopoverTrigger asChild>
                              <button type="button" aria-label="Choose one of your wallets" title="Your wallets" className="grid w-11 shrink-0 place-items-center border border-l-0 border-input bg-background/60 text-muted-foreground transition-colors hover:text-foreground">
                                <BookUser className="size-4" aria-hidden />
                              </button>
                            </PopoverTrigger>
                            <PopoverContent align="end" className="max-h-64 w-64 overflow-y-auto p-1 [scrollbar-width:none] [&::-webkit-scrollbar]:hidden">
                              {others.map((w) => (
                                <button key={w.wallet} type="button" onClick={() => update(r.id, { to: w.wallet })} className="flex w-full items-center justify-between gap-3 px-2.5 py-2 text-left text-sm font-bold transition-colors hover:bg-secondary">
                                  <span className="truncate">{w.label}</span>
                                  <span className="shrink-0 font-mono text-xs font-normal text-muted-foreground">{shortMint(w.wallet)}</span>
                                </button>
                              ))}
                            </PopoverContent>
                          </Popover>
                        )}
                      </div>
                      {bad && <span role="alert" className="text-xs font-bold text-destructive">That isn&apos;t a Solana address.</span>}
                      <div className="flex h-11">
                        <Input inputMode="decimal" value={r.amount} onChange={(e) => update(r.id, { amount: e.target.value })} placeholder="0" aria-label={`Amount of ${label} for wallet ${i + 1}`} className="h-full min-w-0 flex-1 rounded-none px-3 text-right text-sm tabular-nums" />
                        <button type="button" disabled={have === null} onClick={() => update(r.id, { amount: maxFor(r.id) })} className="grid min-w-16 place-items-center border border-l-0 border-input bg-background/60 px-3 text-xs font-bold text-muted-foreground transition-colors hover:text-foreground disabled:opacity-50">
                          {label.length > 6 ? "Max" : `Max ${label}`}
                        </button>
                      </div>
                    </div>
                  );
                })}
                {rows.length < MAX_ROWS && (
                  <button type="button" onClick={() => setRows((x) => [...x, { id: nextId.current++, to: "", amount: "" }])} className="inline-flex w-fit items-center gap-1.5 text-sm font-bold underline underline-offset-4 hover:text-primary">
                    <Plus className="size-4" aria-hidden /> Add another wallet
                  </button>
                )}
                {rows.length > 1 && <p className="text-xs text-muted-foreground">All of it goes in one transfer. Total {fmtAmount(total)} {label}.</p>}
                {duplicates && <span role="alert" className="text-xs font-bold text-destructive">Each address can be used once.</span>}
                {toSelf && <span role="alert" className="text-xs font-bold text-destructive">That is the wallet you are sending from.</span>}
                {tooMuch && <span role="alert" className="text-xs font-bold text-destructive">That is more than the wallet holds.</span>}
                {lowSol && target.mint !== "" && (
                  <div className="flex flex-col gap-1.5 text-xs leading-relaxed">
                    <p role={needsSol ? "alert" : undefined} className={cn("font-bold", needsSol ? "text-destructive" : "text-muted-foreground")}>
                      {sponsored ? "This wallet has no SOL, so Ghost Gas covers the network fee. You sign a short message first." : "This wallet has no SOL for the network fee."}
                    </p>
                    <span className="flex flex-wrap gap-2">
                      <button type="button" onClick={() => setDepositing(true)} className="inline-flex h-8 items-center gap-2 border border-border px-3 text-xs font-bold text-foreground transition-colors hover:border-primary/50">
                        <QrCode className="size-4 text-primary" aria-hidden /> Deposit SOL
                      </button>
                      {canCover && (
                        <button type="button" onClick={() => setCover((c) => !c)} className="inline-flex h-8 items-center gap-2 border border-border px-3 text-xs font-bold text-foreground transition-colors hover:border-primary/50">
                          {cover ? <Wallet className="size-4 text-primary" aria-hidden /> : <Ghost className="size-4 text-primary" aria-hidden />} {cover ? "Use SOL instead" : "Cover the fee with Ghost Gas"}
                        </button>
                      )}
                    </span>
                  </div>
                )}
              </div>
              <div className="flex items-center gap-2.5 border border-border px-3 py-2.5 opacity-50" aria-disabled>
                <LockKeyhole className="size-4 shrink-0 text-muted-foreground" aria-hidden />
                <span className="flex-1 text-sm font-bold">Private transfer</span>
                <span className="text-xs text-muted-foreground">Coming soon</span>
              </div>
              {rowsOk && !duplicates && !toSelf && (
                <label className="flex items-start gap-2.5 text-sm leading-relaxed">
                  <input type="checkbox" checked={checked} onChange={(e) => setChecked(e.target.checked)} className="mt-0.5 size-4 shrink-0 accent-primary" />
                  <span className="min-w-0">I checked {rows.length > 1 ? `these ${rows.length} addresses` : <strong className="font-mono">{shortMint(addresses[0])}</strong>}. This can’t be undone.</span>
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
      </SmoothHeight>
    </Modal>
  );
}
