"use client";

import type { ChainId } from "@/lib/chain/chains.ts";
import { useDemoMode } from "@/components/demo/demoMode";
import { PaperTradeDialog } from "@/components/paper/PaperTradeDialog";
import { usePaperAccount } from "@/components/paper/usePaperAccount";
import { unopenedAccount } from "@/lib/paper/positions.ts";
import Image from "next/image";
import { ArrowDownUp, Check, ExternalLink, Wallet } from "lucide-react";
import { useTranslations } from "next-intl";
import { useCallback, useEffect, useRef, useState } from "react";
import { Modal } from "@/components/kit/Modal";
import { Slider } from "@/components/kit/Slider";
import { MarkLoader } from "@/components/MarkLoader";
import { SafetyNotice } from "@/components/safety/Safety";
import { useSigningWallet } from "@/components/SigningWalletProvider";
import { Input } from "@/components/ui/input";
import { useWallets } from "@/components/useWallets";
import { shortMint } from "@/lib/format.ts";
import { buildSwapTx, DEFAULT_SLIPPAGE_BPS, HIGH_IMPACT_PCT, quoteSwap, SLIPPAGE_CHOICES, solBalance, tokenBalance, mintDecimals, type Side, type SwapQuote } from "@/lib/wallet/swap.ts";
import { cn } from "@/lib/utils";

/** A token to buy or sell. With a `wallet` (a position's own wallet) only that wallet may sign for it; without one, whichever wallet is connected does. */
export interface TradeToken {
  mint: string;
  symbol: string;
  name: string;
  wallet?: string;
  /** The chain it is on, for a demo trade; live trades here are Solana's. */
  chain?: ChainId;
}

/** SOL kept back from a buy for the network fee and the new token account's rent. */
const SOL_RESERVE = 0.01;

const num = (s: string): number => (s.trim() === "" ? NaN : Number(s));
export const fmtAmount = (n: number): string => (n >= 1000 ? n.toLocaleString("en-US", { maximumFractionDigits: 2 }) : n >= 1 ? n.toFixed(4).replace(/\.?0+$/, "") : n.toPrecision(3).replace(/\.?0+$/, ""));

/**
 * Buying or selling one token from the wallet the person has connected to sign. They choose Buy or Sell and how much, see what it would give (priced by Jupiter), and approve one
 * transaction in their own wallet. Nothing is sent without that approval, and nothing here holds a key.
 */
export function TradeDialog(props: { open: boolean; onClose: () => void; onDone: () => void; token: TradeToken; startSide: Side; solUsd: number | null }) {
  // In demo mode the same "Buy" and "Sell" go to the demo account.
  if (useDemoMode()) return <DemoTrade {...props} />;
  return <LiveTrade {...props} />;
}

function DemoTrade({ open, onClose, onDone, token, startSide }: { open: boolean; onClose: () => void; onDone: () => void; token: TradeToken; startSide: Side }) {
  const { account, signer, refresh } = usePaperAccount();
  if (!signer) return null;
  return (
    <PaperTradeDialog startSide={startSide} initial={{ mint: token.mint, symbol: token.symbol, name: token.name, logo: null }} chain={token.chain ?? "solana"} open={open} onClose={onClose} account={account ?? unopenedAccount(signer.address)} opened={Boolean(account)} trader={signer.address} signer={signer} onDone={(next) => { void refresh(next, account); onDone(); }} />
  );
}

function LiveTrade({ open, onClose, onDone, token, startSide, solUsd }: { open: boolean; onClose: () => void; onDone: () => void; token: TradeToken; startSide: Side; solUsd: number | null }) {
  const ts = useTranslations("swap");
  const cm = useTranslations("common");
  const { liveSigner, signerFor, replayAddress, connect, disconnect } = useSigningWallet();
  // The wallet being traded from signs, whichever other wallet is connected too.
  const signer = (token.wallet ? signerFor(token.wallet) : null) ?? liveSigner;
  const isReplayWallet = signer !== null && signer.address === replayAddress;
  const { wallets } = useWallets();
  const [side, setSide] = useState<Side>(startSide);
  const [amount, setAmount] = useState("");
  const [slippage, setSlippage] = useState<number>(DEFAULT_SLIPPAGE_BPS);
  const [balance, setBalance] = useState<{ token: number | null; sol: number | null; decimals: number | null }>({ token: null, sol: null, decimals: null });
  const [quote, setQuote] = useState<SwapQuote | null>(null);
  const [quoting, setQuoting] = useState(false);
  const [problem, setProblem] = useState<string | null>(null);
  const [agreed, setAgreed] = useState(false);
  const [unsafe, setUnsafe] = useState(true);
  const [busy, setBusy] = useState(false);
  const [done, setDone] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  const mint = token.mint;
  const label = token.symbol || token.name || shortMint(mint);
  const wrongWallet = Boolean(signer && token.wallet && signer.address !== token.wallet);
  const connected = Boolean(signer && !wrongWallet);

  // What the connected wallet holds: its SOL, and of this token its balance and decimals (read from the chain, not from the app's history).
  useEffect(() => {
    if (!open || !signer || wrongWallet) return;
    let alive = true;
    void (async () => {
      try {
        const sol = await solBalance(signer.address);
        const t = await tokenBalance(signer.address, mint);
        const decimals = t?.decimals ?? (await mintDecimals(mint));
        if (alive) setBalance({ sol, token: t?.balance ?? 0, decimals });
      } catch (e) {
        if (alive) setProblem(e instanceof Error ? e.message : ts("balanceFailed"));
      }
    })();
    return () => {
      alive = false;
    };
  }, [open, signer, wrongWallet, mint, ts]);

  const value = num(amount);
  const decimals = balance.decimals;
  const ready = Boolean(connected && decimals !== null && value > 0);

  // Price it, shortly after the person stops typing.
  const ask = useRef(0);
  useEffect(() => {
    if (!ready || decimals === null) return;
    const mark = ++ask.current;
    const id = setTimeout(async () => {
      setQuoting(true);
      setProblem(null);
      try {
        const q = await quoteSwap({ side, mint, amount: value, tokenDecimals: decimals, slippageBps: slippage });
        if (ask.current === mark) {
          setQuote(q);
          setAgreed(false);
        }
      } catch (e) {
        if (ask.current === mark) {
          setQuote(null);
          setProblem(e instanceof Error ? e.message : ts("priceFailed"));
        }
      } finally {
        if (ask.current === mark) setQuoting(false);
      }
    }, 450);
    return () => clearTimeout(id);
  }, [ready, decimals, value, slippage, side, mint, ts]);

  const have = side === "sell" ? balance.token : balance.sol;
  const tooMuch = have !== null && value > (side === "buy" ? Math.max(0, have - SOL_RESERVE) : have);
  const impactHigh = (quote?.priceImpactPct ?? 0) >= HIGH_IMPACT_PCT;
  const showQuote = ready && quote && !tooMuch && !quoting;
  const canApprove = Boolean(showQuote && !busy && (!impactHigh || agreed));

  const approve = useCallback(async () => {
    if (!signer || !quote) return;
    setBusy(true);
    setError(null);
    try {
      const tx = await buildSwapTx(quote, signer.address);
      setDone(await signer.signAndSendTransaction(tx));
      onDone();
    } catch (e) {
      const m = e instanceof Error ? e.message : "";
      setError(/reject|declin|denied|cancel/i.test(m) ? ts("declined") : m && m.length < 160 ? m : ts("failed"));
    } finally {
      setBusy(false);
    }
  }, [signer, quote, onDone, ts]);

  const choose = (next: Side) => {
    setSide(next);
    setAmount("");
    setQuote(null);
    setProblem(null);
  };
  const pct = (p: number) => have !== null && setAmount(String(Math.floor(have * p * 1e6) / 1e6));
  const usdOf = (sol: number) => (solUsd ? ` ${ts("aboutUsd", { amount: `$${(sol * solUsd).toFixed(2)}` })}` : "");
  const unitIn = side === "sell" ? label : "SOL";
  const unitOut = side === "sell" ? "SOL" : label;

  return (
    <Modal open={open} onClose={onClose} title={done ? ts("sent") : ts("title", { token: label })} className="sm:max-w-lg" chartHref={done ? null : `/token/${token.mint}`}>
      {done ? (
        <div className="flex flex-col gap-4">
          <p className="flex items-center gap-2 text-sm font-bold"><Check className="size-4 text-primary" aria-hidden /> {ts("approved")}</p>
          <p className="text-sm leading-relaxed text-muted-foreground">{ts("settle")}</p>
          <a href={`https://solscan.io/tx/${done}`} target="_blank" rel="noopener noreferrer" className="inline-flex w-fit items-center gap-1.5 text-sm font-bold text-primary underline underline-offset-4">
            {ts("seeOn", { site: "Solscan" })} <ExternalLink className="size-4" aria-hidden />
          </a>
          <div className="flex justify-end">
            <button type="button" onClick={onClose} className="cut-btn cut-btn-solid inline-flex h-11 items-center px-6 text-sm font-bold">{cm("done")}</button>
          </div>
        </div>
      ) : (
        <div className="flex flex-col gap-5">
          <div className="grid grid-cols-2 gap-2" role="radiogroup" aria-label={ts("buyOrSell")}>
            {(["buy", "sell"] as const).map((s) => (
              <button key={s} type="button" role="radio" aria-checked={side === s} onClick={() => choose(s)} className={cn("h-10 border text-sm font-bold transition-colors", side === s ? "border-primary bg-primary/10 text-primary" : "border-border text-muted-foreground hover:border-primary/50 hover:text-foreground")}>
                {s === "buy" ? cm("buy") : cm("sell")}
              </button>
            ))}
          </div>
          <p className="text-sm leading-relaxed text-muted-foreground">
            {side === "sell" ? ts("sellFor", { token: label, coin: "SOL" }) : ts("buyWith", { token: label, coin: "SOL", address: shortMint(mint) })} {ts("approveNote")}
          </p>

          <div className={cn("flex flex-col gap-2 border p-3", connected ? "border-primary/30 bg-primary/5" : "border-border")}>
            {connected && signer ? (
              <div className="flex items-center justify-between gap-3 text-sm">
                <span className="flex items-center gap-2"><Check className="size-4 text-primary" aria-hidden /> <span>{ts.rich("tradingFrom", { addr: () => <strong className="font-mono">{shortMint(signer.address)}</strong> })}</span></span>
                {isReplayWallet ? <span className="text-xs text-muted-foreground">{ts("strykeWallet")}</span> : <button type="button" onClick={disconnect} className="text-xs text-muted-foreground underline underline-offset-4 hover:text-foreground">{ts("disconnect")}</button>}
              </div>
            ) : (
              <>
                <p className="text-sm font-bold">{token.wallet ? ts("connectThis", { address: shortMint(token.wallet) }) : ts("connectTrading")}</p>
                {wrongWallet && signer && <p className="text-xs text-muted-foreground">Connected now: {shortMint(signer.address)}, which is not that wallet.</p>}
                {wallets.length === 0 ? <p className="text-xs text-muted-foreground">{ts("noSolana")}</p> : wallets.map((w) => (
                  <button key={w.id} type="button" onClick={() => void connect(w).catch((e) => setError(e instanceof Error ? e.message : ts("cantConnect")))} className="flex h-9 items-center gap-2 border border-border px-3 text-left text-sm font-bold transition-colors hover:border-primary/50">
                    {w.icon ? <Image src={w.icon} alt="" width={20} height={20} unoptimized className="size-5" /> : <Wallet className="size-4" aria-hidden />}
                    {w.label}
                  </button>
                ))}
              </>
            )}
          </div>

          {connected && (
            <>
              <div className="flex flex-col gap-2">
                <label className="flex flex-col gap-2">
                  <span className="flex items-baseline justify-between gap-3 text-sm font-bold">
                    {side === "sell" ? ts("amountToSell", { token: label }) : ts("toSpend", { coin: "SOL" })}
                    <span className="text-xs font-normal text-muted-foreground">{have === null ? ts("readingBalance") : ts("youHave", { amount: `${fmtAmount(have)} ${unitIn}` })}</span>
                  </span>
                  <div className="flex h-11">
                    <Input inputMode="decimal" value={amount} onChange={(e) => { setAmount(e.target.value); setQuote(null); }} placeholder="0" aria-label={cm("amount")} className="h-full min-w-0 flex-1 rounded-none px-3 text-right text-sm tabular-nums" />
                    <span className="grid min-w-16 place-items-center border border-l-0 border-input bg-background/60 px-3 text-xs font-bold text-muted-foreground">{unitIn.slice(0, 8)}</span>
                  </div>
                </label>
                {/* How much of the holding to sell, as a share of it: the slider and the amount follow each other. */}
                {side === "sell" && (
                  <div className="flex items-center gap-3">
                    <Slider label={ts("shareToSell", { token: label })} step={1} disabled={!have} value={have ? Math.min(100, Math.round(((Number(amount) || 0) / have) * 100)) : 0} onChange={(p) => (p === 0 ? setAmount("") : pct(p / 100))} />
                    <span className="w-11 shrink-0 text-right text-xs font-bold tabular-nums">{have ? Math.min(100, Math.round(((Number(amount) || 0) / have) * 100)) : 0}%</span>
                  </div>
                )}
                <div className="flex flex-wrap gap-2">
                  {side === "sell" ? [0.25, 0.5, 0.75, 1].map((p) => <button key={p} type="button" onClick={() => pct(p)} className="h-8 border border-border px-3 text-xs font-bold text-muted-foreground transition-colors hover:border-primary/50 hover:text-foreground">{p === 1 ? cm("max") : `${p * 100}%`}</button>) : [0.1, 0.5, 1].map((p) => <button key={p} type="button" onClick={() => setAmount(String(p))} className="h-8 border border-border px-3 text-xs font-bold text-muted-foreground transition-colors hover:border-primary/50 hover:text-foreground">{p} SOL</button>)}
                </div>
                {tooMuch && <p role="alert" className="text-xs font-bold text-destructive">{side === "buy" ? ts("keepForFees", { reserve: `${SOL_RESERVE} SOL`, max: `${fmtAmount(Math.max(0, (have ?? 0) - SOL_RESERVE))} SOL` }) : ts("tooMuch")}</p>}
              </div>

              <div className="flex flex-col gap-2">
                <span className="text-sm font-bold">{ts("slippage")}</span>
                <div className="flex gap-2" role="radiogroup" aria-label={ts("slippage")}>
                  {SLIPPAGE_CHOICES.map((b) => (
                    <button key={b} type="button" role="radio" aria-checked={slippage === b} onClick={() => setSlippage(b)} className={cn("h-8 border px-3 text-xs font-bold transition-colors", slippage === b ? "border-primary bg-primary/10 text-primary" : "border-border text-muted-foreground hover:border-primary/50")}>{b / 100}%</button>
                  ))}
                </div>
              </div>

              {quoting && <p role="status" className="flex items-center gap-2 text-sm text-muted-foreground"><MarkLoader className="size-4" /> {ts("gettingPrice")}</p>}
              {problem && !quoting && <p role="alert" className="border border-destructive/50 bg-destructive/10 px-3 py-2 text-sm font-bold">{problem}</p>}
              {showQuote && quote && (
                <div className="flex flex-col gap-1.5 border border-border bg-background/40 p-3 text-sm">
                  <div className="flex items-center justify-between gap-3"><span className="text-muted-foreground">{ts("youPay")}</span><strong className="tabular-nums">{fmtAmount(quote.inAmount)} {unitIn}</strong></div>
                  <div className="flex items-center justify-between gap-3"><span className="flex items-center gap-1.5 text-muted-foreground"><ArrowDownUp className="size-3.5" aria-hidden /> {ts("youGet")}</span><strong className="tabular-nums">{fmtAmount(quote.outAmount)} {unitOut}{side === "sell" ? usdOf(quote.outAmount) : ""}</strong></div>
                  <div className="flex items-center justify-between gap-3"><span className="text-muted-foreground">At least, if the price moves {slippage / 100}%</span><span className="tabular-nums">{fmtAmount(quote.minOutAmount)} {unitOut}</span></div>
                  <div className="flex items-center justify-between gap-3"><span className="text-muted-foreground">{ts("impact")}</span><span className={cn("tabular-nums", impactHigh && "font-bold text-destructive")}>{quote.priceImpactPct < 0.01 ? ts("under") : quote.priceImpactPct.toFixed(2)}%</span></div>
                  {quote.route.length > 0 && <div className="flex items-center justify-between gap-3"><span className="text-muted-foreground">{ts("through")}</span><span className="truncate">{quote.route.join(", ")}</span></div>}
                </div>
              )}
              {impactHigh && showQuote && (
                <label className="flex items-start gap-2.5 text-sm leading-relaxed">
                  <input type="checkbox" checked={agreed} onChange={(e) => setAgreed(e.target.checked)} className="mt-0.5 size-4 shrink-0 accent-primary" />
                  <span>{ts("impactHigh")}</span>
                </label>
              )}
            </>
          )}

          {side === "buy" && <SafetyNotice mint={mint} chain={"solana"} onBlocked={setUnsafe} />}
          {error && <p role="alert" className="border border-destructive/50 bg-destructive/10 px-3 py-2 text-sm font-bold">{error}</p>}
          <div className="flex flex-wrap items-center justify-end gap-3 pt-1">
            <button type="button" onClick={onClose} className="inline-flex h-11 items-center px-3 text-sm font-bold underline underline-offset-4 hover:text-primary">{cm("cancel")}</button>
            <button type="button" onClick={() => void approve()} disabled={!canApprove || (side === "buy" && unsafe)} className="cut-btn cut-btn-solid inline-flex h-11 items-center gap-2 px-6 text-sm font-bold disabled:opacity-50">
              {busy && <MarkLoader className="size-4" />} {busy ? ts("waitingWallet") : ts("approveInWallet")}
            </button>
          </div>
        </div>
      )}
    </Modal>
  );
}
