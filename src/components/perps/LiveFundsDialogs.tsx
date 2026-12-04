"use client";

import { ExchangeHyperliquid, NetworkArbitrumOne } from "@web3icons/react";
import { ArrowRight, Check, ExternalLink } from "lucide-react";
import { useEffect, useMemo, useState } from "react";
import { DepositBody, Doodles, type Mark } from "@/components/DepositDialog";
import { Modal } from "@/components/kit/Modal";
import { MarkLoader } from "@/components/MarkLoader";
import { UnitInput } from "@/components/perps/ExitFields";
import { useSigningWallet } from "@/components/SigningWalletProvider";
import { useMoney } from "@/components/SettingsProvider";
import { chainOf, txUrl } from "@/lib/chain/chains.ts";
import { shortMint } from "@/lib/format.ts";
import { ARBITRUM_USDC, HYPERLIQUID_BRIDGE, MIN_DEPOSIT_USDC, WITHDRAW_FEE_USDC } from "@/lib/perps/hyperliquid.ts";
import { cn } from "@/lib/utils";
import { EvmCancelled, nativeBalance, toUnits, tokenBalanceOf, transferTx } from "@/lib/wallet/evm.ts";

const arbitrum = chainOf("arbitrum");
const chip = "h-8 border border-border px-3 text-xs font-bold text-muted-foreground transition-colors hover:border-primary/50 hover:text-foreground";
const cancelBtn = "inline-flex h-11 items-center px-3 text-sm font-bold underline underline-offset-4 hover:text-primary";
const solid = "cut-btn cut-btn-solid inline-flex h-11 items-center gap-2 px-6 text-sm font-bold disabled:opacity-50";
const down2 = (n: number) => Math.floor(n * 100 + 1e-9) / 100;

const ARBITRUM_MARKS: Mark[] = [NetworkArbitrumOne];
const HYPERLIQUID_MARKS: Mark[] = [ExchangeHyperliquid];

/**
 * Depositing to Hyperliquid, in two steps in one dialog. First, the wallet's address on Arbitrum, to send USDC (and a little ETH for the fee) to. Then, from "Move to
 * Hyperliquid", the amount to send from the wallet to Hyperliquid's bridge; it lands in the wallet's Hyperliquid account in about a minute. The wallet shows the transfer
 * and asks for approval. Under MIN_DEPOSIT_USDC is lost at the bridge, so it can't be sent. The marks behind it turn from Arbitrum's to Hyperliquid's on the second step.
 */
export function LiveDepositDialog({ open, onClose, wallet, label }: { open: boolean; onClose: () => void; wallet: string; label: string }) {
  const { evmSignerFor } = useSigningWallet();
  const signer = useMemo(() => evmSignerFor(wallet), [wallet, evmSignerFor]);
  const [moving, setMoving] = useState(false);
  const [have, setHave] = useState<{ usdc: number; raw: bigint; gas: number } | null>(null);
  const [amount, setAmount] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [done, setDone] = useState<string | null>(null);

  // The balance is read afresh each time the second step opens, so USDC sent to the address on the first step is counted.
  useEffect(() => {
    if (!open || !moving) return;
    let alive = true;
    void Promise.all([tokenBalanceOf("arbitrum", ARBITRUM_USDC, wallet), nativeBalance(arbitrum, wallet)])
      .then(([t, gas]) => alive && setHave({ usdc: t.balance, raw: t.raw, gas }))
      .catch(() => alive && setError("Your balance on Arbitrum couldn't be read. Try again in a moment."));
    return () => {
      alive = false;
    };
  }, [open, moving, wallet]);

  const raw = toUnits(amount, 6);
  const n = Number(amount);
  const empty = have !== null && have.raw === BigInt(0);
  const tooLittle = amount.trim() !== "" && n > 0 && n < MIN_DEPOSIT_USDC;
  const tooMuch = have !== null && raw !== null && raw > have.raw;
  const noGas = have !== null && !empty && have.gas <= 0;
  const canSend = Boolean(signer && raw !== null && !tooLittle && !tooMuch && !noGas && !busy);

  const toStep = (next: boolean) => {
    setMoving(next);
    setHave(null);
    setError(null);
  };

  async function send() {
    if (!signer || raw === null) return;
    setBusy(true);
    setError(null);
    try {
      setDone(await signer.sendTransaction(transferTx(42161, ARBITRUM_USDC, HYPERLIQUID_BRIDGE, raw)));
    } catch (e) {
      setError(e instanceof EvmCancelled || /reject|declin|denied|cancel|closed/i.test(e instanceof Error ? e.message : "") ? "You declined it in your wallet, so nothing was sent." : "The deposit couldn't be sent. Nothing was sent unless your wallet says so.");
    } finally {
      setBusy(false);
    }
  }

  const doneUrl = done ? txUrl(arbitrum, done) : null;
  return (
    <Modal open={open} onClose={() => !busy && onClose()} title={done ? "Deposit sent" : moving ? "Move to Hyperliquid" : "Deposit USDC on Arbitrum"} className="sm:max-w-md">
      <div className="relative -m-5 p-5 sm:-m-6 sm:p-6">
        <Doodles marks={moving ? HYPERLIQUID_MARKS : ARBITRUM_MARKS} count={4} />
        <div className="relative">
          {done ? (
            <div className="flex flex-col gap-4">
              <p className="flex items-start gap-2 text-sm font-bold"><Check className="mt-0.5 size-4 shrink-0 text-primary" aria-hidden /> Sent. It reaches your Hyperliquid account in about a minute.</p>
              {doneUrl && (
                <a href={doneUrl} target="_blank" rel="noopener noreferrer" className="inline-flex w-fit items-center gap-1.5 text-sm font-bold text-primary underline underline-offset-4">
                  See it on {new URL(doneUrl).hostname.replace(/^www\./, "")} <ExternalLink className="size-4" aria-hidden />
                </a>
              )}
              <div className="flex justify-end">
                <button type="button" onClick={onClose} className={solid}>Done</button>
              </div>
            </div>
          ) : !moving ? (
            <div className="flex flex-col gap-4">
              <p className="text-sm leading-relaxed text-muted-foreground">Send USDC on Arbitrum to this wallet, with a little ETH on Arbitrum for the network fee. Then move it to Hyperliquid.</p>
              <DepositBody wallets={[{ address: wallet, label }]} address={wallet} setAddress={() => {}} chain="arbitrum" />
              <div className="flex justify-end pt-1">
                <button type="button" onClick={() => toStep(true)} className={cn(solid, "backdrop-blur-sm")}>
                  Move to Hyperliquid <ArrowRight className="size-4" aria-hidden />
                </button>
              </div>
            </div>
          ) : (
            <div className="flex flex-col gap-4">
              <p className="text-sm leading-relaxed text-muted-foreground">From {label} ({shortMint(wallet)}), USDC on Arbitrum only. Your wallet shows the transfer before it goes.</p>
              <div className="flex flex-col gap-2">
                <span className="flex items-baseline justify-between gap-3 text-sm font-bold">
                  Amount
                  <span className="text-xs font-normal text-muted-foreground">{have === null ? "Reading your balance" : `You have ${have.usdc.toLocaleString("en-US", { maximumFractionDigits: 2 })} USDC`}</span>
                </span>
                <div className="backdrop-blur-sm">
                  <UnitInput value={amount} onChange={setAmount} unit="USDC" label="Amount to deposit" />
                </div>
                <div className="flex flex-wrap gap-2">
                  {[0.25, 0.5, 1].map((s) => (
                    <button key={s} type="button" disabled={!have || empty} onClick={() => have && setAmount(s === 1 ? String(Number(have.raw) / 1e6) : String(down2(have.usdc * s)))} className={cn(chip, "bg-background/40 backdrop-blur-sm disabled:pointer-events-none disabled:opacity-50")}>
                      {s === 1 ? "Max" : `${s * 100}%`}
                    </button>
                  ))}
                </div>
                {empty && <span role="alert" className="text-xs font-bold text-destructive">No USDC on Arbitrum in this wallet yet. Go back to see its address and send some to it.</span>}
                {tooLittle && <span role="alert" className="text-xs font-bold text-destructive">Deposit at least {MIN_DEPOSIT_USDC} USDC. Hyperliquid&apos;s bridge keeps anything less.</span>}
                {tooMuch && !empty && <span role="alert" className="text-xs font-bold text-destructive">That is more than the wallet holds.</span>}
                {noGas && <span role="alert" className="text-xs font-bold text-destructive">The wallet needs a little ETH on Arbitrum to pay the network fee.</span>}
              </div>
              {error && <p role="alert" className="border border-destructive/50 bg-destructive/10 px-3 py-2 text-sm font-bold">{error}</p>}
              <div className="flex flex-wrap items-center justify-between gap-3 pt-1">
                <button type="button" onClick={() => toStep(false)} disabled={busy} className={cn(cancelBtn, "backdrop-blur-sm")}>Back</button>
                <button type="button" onClick={() => void send()} disabled={!canSend} className={cn(solid, "backdrop-blur-sm")}>
                  {busy && <MarkLoader className="size-4" />} {busy ? "Waiting for your wallet" : "Deposit"}
                </button>
              </div>
            </div>
          )}
        </div>
      </div>
    </Modal>
  );
}

/** Withdrawing USDC from Hyperliquid to the same wallet on Arbitrum, signed by the wallet. Hyperliquid takes WITHDRAW_FEE_USDC and sends the rest in a few minutes. */
export function LiveWithdrawDialog({ open, onClose, available, label, withdraw }: { open: boolean; onClose: () => void; available: number; label: string; withdraw: (amount: string) => Promise<string | null> }) {
  const fmt = useMoney();
  const [amount, setAmount] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [done, setDone] = useState(false);
  const n = Number(amount);
  const valid = /^\d+(\.\d{1,6})?$/.test(amount.trim());
  const tooLittle = valid && n <= WITHDRAW_FEE_USDC;
  const tooMuch = valid && n > available + 1e-9;
  const ok = valid && !tooLittle && !tooMuch && !busy;

  async function submit() {
    setBusy(true);
    setError(null);
    const err = await withdraw(amount.trim());
    setBusy(false);
    if (err) setError(err);
    else setDone(true);
  }

  return (
    <Modal open={open} onClose={() => !busy && onClose()} title={done ? "Withdrawal on its way" : "Withdraw to your wallet"} className="sm:max-w-md">
      {done ? (
        <div className="flex flex-col gap-4">
          <p className="flex items-start gap-2 text-sm font-bold"><Check className="mt-0.5 size-4 shrink-0 text-primary" aria-hidden /> Hyperliquid has it. {fmt(n - WITHDRAW_FEE_USDC, "USD")} of USDC reaches {label} on Arbitrum in a few minutes.</p>
          <div className="flex justify-end">
            <button type="button" onClick={onClose} className={solid}>Done</button>
          </div>
        </div>
      ) : (
        <div className="flex flex-col gap-4">
          <p className="text-sm leading-relaxed text-muted-foreground">To {label}, as USDC on Arbitrum. Your wallet signs it: the trading key can&apos;t withdraw.</p>
          <div className="flex flex-col gap-2">
            <span className="flex items-baseline justify-between gap-3 text-sm font-bold">
              Amount
              <button type="button" onClick={() => setAmount(String(down2(available)))} className="text-xs font-normal text-muted-foreground underline-offset-4 transition-colors hover:text-primary hover:underline">Available {fmt(available, "USD")}</button>
            </span>
            <UnitInput value={amount} onChange={setAmount} unit="USDC" label="Amount to withdraw" />
            {tooLittle && <span role="alert" className="text-xs font-bold text-destructive">Withdraw more than the {fmt(WITHDRAW_FEE_USDC, "USD")} fee.</span>}
            {tooMuch && <span role="alert" className="text-xs font-bold text-destructive">That is more than is available. Close positions to free more.</span>}
          </div>
          {ok && (
            <dl className="flex flex-col gap-1.5 border border-border bg-background/40 p-3 text-sm">
              <div className="flex items-center justify-between gap-3"><dt className="text-muted-foreground">Hyperliquid&apos;s fee</dt><dd className="tabular-nums">{fmt(WITHDRAW_FEE_USDC, "USD")}</dd></div>
              <div className="flex items-center justify-between gap-3"><dt className="text-muted-foreground">You receive</dt><dd className="font-bold tabular-nums">{fmt(n - WITHDRAW_FEE_USDC, "USD")}</dd></div>
            </dl>
          )}
          {error && <p role="alert" className="border border-destructive/50 bg-destructive/10 px-3 py-2 text-sm font-bold">{error}</p>}
          <div className="flex flex-wrap items-center justify-end gap-3 pt-1">
            <button type="button" onClick={onClose} disabled={busy} className={cancelBtn}>Cancel</button>
            <button type="button" onClick={() => void submit()} disabled={!ok} className={solid}>
              {busy && <MarkLoader className="size-4" />} {busy ? "Waiting for your wallet" : "Withdraw"}
            </button>
          </div>
        </div>
      )}
    </Modal>
  );
}
