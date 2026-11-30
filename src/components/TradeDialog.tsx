"use client";

import Image from "next/image";
import { ArrowDownUp, Check, ExternalLink, Wallet } from "lucide-react";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { Modal } from "@/components/kit/Modal";
import { MarkLoader } from "@/components/MarkLoader";
import { useSigningWallet } from "@/components/SigningWalletProvider";
import { TokenLogo } from "@/components/TokenLogo";
import { Input } from "@/components/ui/input";
import { useWallets } from "@/components/useWallets";
import { shortMint } from "@/lib/format.ts";
import { isMint, type TokenHit } from "@/lib/tokens/search.ts";
import { buildSwapTx, DEFAULT_SLIPPAGE_BPS, HIGH_IMPACT_PCT, mintDecimals, quoteSwap, SLIPPAGE_CHOICES, solBalance, tokenBalance, type Side, type SwapQuote } from "@/lib/wallet/swap.ts";
import { cn } from "@/lib/utils";

/** A token the person holds and can sell: where it is, and what to call it. */
export interface Sellable {
  mint: string;
  wallet: string;
  symbol: string;
  name: string;
  logo: string | null;
}

/** SOL kept back from a buy for the network fee and the new token account's rent. */
const SOL_RESERVE = 0.01;

const num = (s: string): number => (s.trim() === "" ? NaN : Number(s));
export const fmtAmount = (n: number): string => (n >= 1000 ? n.toLocaleString("en-US", { maximumFractionDigits: 2 }) : n >= 1 ? n.toFixed(4).replace(/\.?0+$/, "") : n.toPrecision(3).replace(/\.?0+$/, ""));

/**
 * Buying or selling a token from the wallet the person has connected to sign. They choose what and how much, see what it would give (priced by Jupiter), and approve one
 * transaction in their own wallet. Nothing is sent without that approval, and nothing here holds a key.
 */
export function TradeDialog({ side, open, onClose, onDone, target, sellable, solUsd }: { side: Side; open: boolean; onClose: () => void; onDone: () => void; /** A token to start with (the Sell button on a row). */ target?: Sellable | null; /** What the connected wallet could sell, for choosing from. */ sellable: Sellable[]; solUsd: number | null }) {
  const { signer, connect, disconnect } = useSigningWallet();
  const { wallets } = useWallets();
  const [chosen, setChosen] = useState<Sellable | TokenHit | null>(target ?? null);
  const [amount, setAmount] = useState("");
  const [slippage, setSlippage] = useState<number>(DEFAULT_SLIPPAGE_BPS);
  const [balance, setBalance] = useState<{ token: number | null; sol: number | null; decimals: number | null }>({ token: null, sol: null, decimals: null });
  const [quote, setQuote] = useState<SwapQuote | null>(null);
  const [quoting, setQuoting] = useState(false);
  const [problem, setProblem] = useState<string | null>(null);
  const [agreed, setAgreed] = useState(false);
  const [busy, setBusy] = useState(false);
  const [done, setDone] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [text, setText] = useState("");
  const [hits, setHits] = useState<TokenHit[]>([]);

  const mint = chosen?.mint ?? null;
  const mine = useMemo(() => sellable.filter((s) => s.wallet === signer?.address), [sellable, signer]);
  const wrongWallet = Boolean(signer && target && signer.address !== target.wallet);

  // What the connected wallet holds: its SOL, and for the token its balance and decimals (read from the chain, not from the app's history).
  useEffect(() => {
    if (!open || !signer) return;
    let alive = true;
    void (async () => {
      try {
        const sol = await solBalance(signer.address);
        let token: number | null = null;
        let decimals: number | null = null;
        if (mint) {
          const t = await tokenBalance(signer.address, mint);
          token = t?.balance ?? 0;
          decimals = t?.decimals ?? (side === "buy" ? await mintDecimals(mint) : null);
        }
        if (alive) setBalance({ sol, token, decimals });
      } catch (e) {
        if (alive) setProblem(e instanceof Error ? e.message : "Your balance couldn't be read.");
      }
    })();
    return () => {
      alive = false;
    };
  }, [open, signer, mint, side]);

  // Buying: a pasted address is the token, and anything else is searched for.
  useEffect(() => {
    const q = text.trim();
    if (side !== "buy" || q.length < 2 || isMint(q)) return;
    let alive = true;
    const id = setTimeout(async () => {
      try {
        const res = await fetch(`/api/tokens/search?q=${encodeURIComponent(q)}`);
        const j = (await res.json().catch(() => null)) as { hits?: TokenHit[] } | null;
        if (alive) setHits(res.ok ? (j?.hits ?? []).slice(0, 5) : []);
      } catch {
        if (alive) setHits([]);
      }
    }, 280);
    return () => {
      alive = false;
      clearTimeout(id);
    };
  }, [text, side]);
  const value = num(amount);
  const decimals = balance.decimals;
  const ready = Boolean(signer && mint && decimals !== null && value > 0 && !wrongWallet);

  // Price it, shortly after the person stops typing.
  const ask = useRef(0);
  useEffect(() => {
    if (!ready || !mint || decimals === null) return;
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
          setProblem(e instanceof Error ? e.message : "The price couldn't be read.");
        }
      } finally {
        if (ask.current === mark) setQuoting(false);
      }
    }, 450);
    return () => clearTimeout(id);
  }, [ready, mint, decimals, value, slippage, side]);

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
      setError(/reject|declin|denied|cancel/i.test(m) ? "You declined it in your wallet, so nothing was sent." : m && m.length < 160 ? m : "The swap couldn't be completed. Nothing was sent unless your wallet says so.");
    } finally {
      setBusy(false);
    }
  }, [signer, quote, onDone]);

  const title = side === "sell" ? "Sell" : "Buy";
  const label = chosen ? (("symbol" in chosen && chosen.symbol) || ("name" in chosen && chosen.name) || shortMint(chosen.mint)) : "";
  const pct = (p: number) => have !== null && setAmount(String(Math.floor(have * p * 1e6) / 1e6));
  const usdOf = (sol: number) => (solUsd ? ` (about $${(sol * solUsd).toFixed(2)})` : "");

  return (
    <Modal open={open} onClose={onClose} title={done ? `${title} sent` : `${title} ${label}`.trim()} className="sm:max-w-lg">
      {done ? (
        <div className="flex flex-col gap-4">
          <p className="flex items-center gap-2 text-sm font-bold"><Check className="size-4 text-primary" aria-hidden /> Your wallet approved it and sent it to the network.</p>
          <p className="text-sm leading-relaxed text-muted-foreground">It can take a few seconds to settle. Your positions update after the next sync.</p>
          <a href={`https://solscan.io/tx/${done}`} target="_blank" rel="noopener noreferrer" className="inline-flex w-fit items-center gap-1.5 text-sm font-bold text-primary underline underline-offset-4">
            See it on Solscan <ExternalLink className="size-4" aria-hidden />
          </a>
          <div className="flex justify-end">
            <button type="button" onClick={onClose} className="cut-btn cut-btn-solid inline-flex h-11 items-center px-6 text-sm font-bold">Done</button>
          </div>
        </div>
      ) : (
        <div className="flex flex-col gap-5">
          <p className="text-sm leading-relaxed text-muted-foreground">
            {side === "sell" ? "Choose how much to sell. You get SOL." : "Choose a token and how much SOL to spend."} Your wallet shows the swap and asks you to approve it. Nothing is sent without that.
          </p>

          <div className={cn("flex flex-col gap-2 border p-3", signer && !wrongWallet ? "border-primary/30 bg-primary/5" : "border-border")}>
            {signer && !wrongWallet ? (
              <div className="flex items-center justify-between gap-3 text-sm">
                <span className="flex items-center gap-2"><Check className="size-4 text-primary" aria-hidden /> Trading from <strong className="font-mono">{shortMint(signer.address)}</strong></span>
                <button type="button" onClick={disconnect} className="text-xs text-muted-foreground underline underline-offset-4 hover:text-foreground">Disconnect</button>
              </div>
            ) : (
              <>
                <p className="text-sm font-bold">{target ? `Connect ${shortMint(target.wallet)} to continue.` : "Connect the wallet you trade with."}</p>
                {wrongWallet && signer && <p className="text-xs text-muted-foreground">Connected now: {shortMint(signer.address)}, which is not that wallet.</p>}
                {wallets.length === 0 ? <p className="text-xs text-muted-foreground">No Solana wallet found in this browser.</p> : wallets.map((w) => (
                  <button key={w.id} type="button" onClick={() => void connect(w).catch((e) => setError(e instanceof Error ? e.message : "The wallet couldn't connect."))} className="flex h-9 items-center gap-2 border border-border px-3 text-left text-sm font-bold transition-colors hover:border-primary/50">
                    {w.icon ? <Image src={w.icon} alt="" width={20} height={20} unoptimized className="size-5" /> : <Wallet className="size-4" aria-hidden />}
                    {w.label}
                  </button>
                ))}
              </>
            )}
          </div>

          {signer && !wrongWallet && (
            <>
              {!target && side === "sell" && (
                <div className="flex flex-col gap-2">
                  <span className="text-sm font-bold">Token</span>
                  {mine.length === 0 ? <p className="text-xs text-muted-foreground">This wallet has no open position to sell.</p> : mine.map((s) => (
                    <button key={s.mint} type="button" onClick={() => { setChosen(s); setAmount(""); setQuote(null); }} aria-pressed={chosen?.mint === s.mint} className={cn("flex h-11 items-center gap-3 border px-3 text-left text-sm font-bold transition-colors", chosen?.mint === s.mint ? "border-primary bg-primary/10" : "border-border hover:border-primary/50")}>
                      <TokenLogo logo={s.logo} mint={s.mint} size={24} /> {s.symbol || shortMint(s.mint)} <span className="truncate text-xs font-normal text-muted-foreground">{s.name}</span>
                    </button>
                  ))}
                </div>
              )}

              {side === "buy" && (
                <div className="flex flex-col gap-2">
                  <label className="flex flex-col gap-2">
                    <span className="text-sm font-bold">Token</span>
                    <Input value={text} onChange={(e) => { const v = e.target.value; const q = v.trim(); setText(v); setQuote(null); setChosen(isMint(q) ? { mint: q, name: shortMint(q), symbol: "", logo: null, priceUsd: null, marketCap: null, liquidityUsd: 0, volume24h: 0 } : null); }} placeholder="Search by name or paste an address" autoComplete="off" spellCheck={false} className="h-11 rounded-none px-3 text-sm" />
                  </label>
                  {!chosen && text.trim().length >= 2 && hits.map((h) => (
                    <button key={h.mint} type="button" onClick={() => { setChosen(h); setText(h.symbol || h.name); setHits([]); setQuote(null); }} className="flex h-11 items-center gap-3 border border-border px-3 text-left text-sm font-bold transition-colors hover:border-primary/50">
                      <TokenLogo logo={h.logo} mint={h.mint} size={24} /> {h.symbol} <span className="truncate text-xs font-normal text-muted-foreground">{h.name} · {shortMint(h.mint)}</span>
                    </button>
                  ))}
                  {chosen && <p className="text-xs text-muted-foreground">Buying <strong className="text-foreground">{label}</strong> ({shortMint(chosen.mint)}). Check the address: anyone can make a token with any name.</p>}
                </div>
              )}

              {chosen && (
                <div className="flex flex-col gap-2">
                  <label className="flex flex-col gap-2">
                    <span className="flex items-baseline justify-between gap-3 text-sm font-bold">
                      {side === "sell" ? `Amount of ${label} to sell` : "SOL to spend"}
                      <span className="text-xs font-normal text-muted-foreground">{have === null ? "Reading your balance" : `You have ${fmtAmount(have)} ${side === "sell" ? label : "SOL"}`}</span>
                    </span>
                    <div className="flex h-11">
                      <Input inputMode="decimal" value={amount} onChange={(e) => { setAmount(e.target.value); setQuote(null); }} placeholder="0" aria-label="Amount" className="h-full min-w-0 flex-1 rounded-none px-3 text-right text-sm tabular-nums" />
                      <span className="grid min-w-16 place-items-center border border-l-0 border-input bg-background/60 px-3 text-xs font-bold text-muted-foreground">{side === "sell" ? label.slice(0, 8) : "SOL"}</span>
                    </div>
                  </label>
                  <div className="flex flex-wrap gap-2">
                    {side === "sell" ? [0.25, 0.5, 0.75, 1].map((p) => <button key={p} type="button" onClick={() => pct(p)} className="h-8 border border-border px-3 text-xs font-bold text-muted-foreground transition-colors hover:border-primary/50 hover:text-foreground">{p === 1 ? "Max" : `${p * 100}%`}</button>) : [0.1, 0.5, 1].map((p) => <button key={p} type="button" onClick={() => setAmount(String(p))} className="h-8 border border-border px-3 text-xs font-bold text-muted-foreground transition-colors hover:border-primary/50 hover:text-foreground">{p} SOL</button>)}
                  </div>
                  {tooMuch && <p role="alert" className="text-xs font-bold text-destructive">{side === "buy" ? `Keep about ${SOL_RESERVE} SOL for fees: you can spend up to ${fmtAmount(Math.max(0, (have ?? 0) - SOL_RESERVE))} SOL.` : "That is more than the wallet holds."}</p>}
                </div>
              )}

              {chosen && (
                <div className="flex flex-col gap-2">
                  <span className="text-sm font-bold">Slippage</span>
                  <div className="flex gap-2" role="radiogroup" aria-label="Slippage">
                    {SLIPPAGE_CHOICES.map((b) => (
                      <button key={b} type="button" role="radio" aria-checked={slippage === b} onClick={() => setSlippage(b)} className={cn("h-8 border px-3 text-xs font-bold transition-colors", slippage === b ? "border-primary bg-primary/10 text-primary" : "border-border text-muted-foreground hover:border-primary/50")}>{b / 100}%</button>
                    ))}
                  </div>
                </div>
              )}

              {quoting && <p role="status" className="flex items-center gap-2 text-sm text-muted-foreground"><MarkLoader className="size-4" /> Getting the price</p>}
              {problem && !quoting && <p role="alert" className="border border-destructive/50 bg-destructive/10 px-3 py-2 text-sm font-bold">{problem}</p>}
              {showQuote && quote && (
                <div className="flex flex-col gap-1.5 border border-border bg-background/40 p-3 text-sm">
                  <div className="flex items-center justify-between gap-3"><span className="text-muted-foreground">You pay</span><strong className="tabular-nums">{fmtAmount(quote.inAmount)} {side === "sell" ? label : "SOL"}</strong></div>
                  <div className="flex items-center justify-between gap-3"><span className="flex items-center gap-1.5 text-muted-foreground"><ArrowDownUp className="size-3.5" aria-hidden /> You get about</span><strong className="tabular-nums">{fmtAmount(quote.outAmount)} {side === "sell" ? "SOL" : label}{side === "sell" ? usdOf(quote.outAmount) : ""}</strong></div>
                  <div className="flex items-center justify-between gap-3"><span className="text-muted-foreground">At least, if the price moves {slippage / 100}%</span><span className="tabular-nums">{fmtAmount(quote.minOutAmount)} {side === "sell" ? "SOL" : label}</span></div>
                  <div className="flex items-center justify-between gap-3"><span className="text-muted-foreground">Price impact</span><span className={cn("tabular-nums", impactHigh && "font-bold text-destructive")}>{quote.priceImpactPct < 0.01 ? "under 0.01" : quote.priceImpactPct.toFixed(2)}%</span></div>
                  {quote.route.length > 0 && <div className="flex items-center justify-between gap-3"><span className="text-muted-foreground">Through</span><span className="truncate">{quote.route.join(", ")}</span></div>}
                </div>
              )}
              {impactHigh && showQuote && (
                <label className="flex items-start gap-2.5 text-sm leading-relaxed">
                  <input type="checkbox" checked={agreed} onChange={(e) => setAgreed(e.target.checked)} className="mt-0.5 size-4 shrink-0 accent-primary" />
                  <span>The price impact is high: this swap moves the price against you. I want to go ahead anyway.</span>
                </label>
              )}
            </>
          )}

          {error && <p role="alert" className="border border-destructive/50 bg-destructive/10 px-3 py-2 text-sm font-bold">{error}</p>}
          <div className="flex flex-wrap items-center justify-end gap-3 pt-1">
            <button type="button" onClick={onClose} className="inline-flex h-11 items-center px-3 text-sm font-bold underline underline-offset-4 hover:text-primary">Cancel</button>
            <button type="button" onClick={() => void approve()} disabled={!canApprove} className="cut-btn cut-btn-solid inline-flex h-11 items-center gap-2 px-6 text-sm font-bold disabled:opacity-50">
              {busy && <MarkLoader className="size-4" />} {busy ? "Waiting for your wallet" : `Approve in your wallet`}
            </button>
          </div>
        </div>
      )}
    </Modal>
  );
}
