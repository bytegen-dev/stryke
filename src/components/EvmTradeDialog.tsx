"use client";

import { ArrowDownUp, Check, ExternalLink, Wallet } from "lucide-react";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { formatUnits } from "viem";
import { Modal } from "@/components/kit/Modal";
import { MarkLoader } from "@/components/MarkLoader";
import { useSigningWallet } from "@/components/SigningWalletProvider";
import { Input } from "@/components/ui/input";
import { fmtAmount } from "@/components/TradeDialog";
import { chainOf, txUrl, type ChainId } from "@/lib/chain/chains.ts";
import { shortMint } from "@/lib/format.ts";
import { cn } from "@/lib/utils";
import { allowance, approveTx, buildEvmSwap, EvmCancelled, findEvmWallets, injectedSigner, NATIVE_TOKEN, nativeBalance, quoteEvmSwap, toUnits, tokenBalanceOf, tokenDecimals, waitForTx, type EvmQuote } from "@/lib/wallet/evm.ts";
import { HIGH_IMPACT_PCT, SLIPPAGE_CHOICES, DEFAULT_SLIPPAGE_BPS, type Side } from "@/lib/wallet/swap.ts";

/** Coin kept back from a buy for the network fee: more on Ethereum, where fees are higher. */
const GAS_RESERVE: Partial<Record<ChainId, number>> = { ethereum: 0.003, bnb: 0.002, base: 0.0003, arbitrum: 0.0003 };

/**
 * Buying or selling a token on an EVM chain from one of the person's own wallets there (a Privy wallet, or an extension wallet they connected). Priced and built by
 * KyberSwap, which routes across the chain's exchanges; the wallet shows the transaction and asks the person to approve it. A sell first lets the router move exactly the
 * amount sold (a second approval), never more.
 */
export function EvmTradeDialog({ open, onClose, onDone, token, chain: chainId, startSide, nativeUsd }: { open: boolean; onClose: () => void; onDone: () => void; token: { mint: string; symbol: string; name: string; wallet?: string }; chain: ChainId; startSide: Side; nativeUsd: number | null }) {
  const chain = chainOf(chainId);
  const coin = chain.native.symbol;
  const { evmSignerFor, adoptEvm } = useSigningWallet();
  // One signer for as long as the wallet and its way of signing stay the same: the reads and the price below follow its address, not each new object.
  const signer = useMemo(() => (token.wallet ? evmSignerFor(token.wallet) : null), [token.wallet, evmSignerFor]);
  const signerAddress = signer?.address ?? null;
  const [side, setSide] = useState<Side>(startSide);
  const [amount, setAmount] = useState("");
  const [slippage, setSlippage] = useState<number>(DEFAULT_SLIPPAGE_BPS);
  const [balance, setBalance] = useState<{ token: number | null; coin: number | null; decimals: number | null }>({ token: null, coin: null, decimals: null });
  const [quote, setQuote] = useState<EvmQuote | null>(null);
  const [quoting, setQuoting] = useState(false);
  const [problem, setProblem] = useState<string | null>(null);
  const [agreed, setAgreed] = useState(false);
  const [busy, setBusy] = useState<string | null>(null);
  const [done, setDone] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [connecting, setConnecting] = useState(false);
  const label = token.symbol || token.name || shortMint(token.mint);

  useEffect(() => {
    if (!open || !signerAddress) return;
    let alive = true;
    void (async () => {
      try {
        const [c, t] = await Promise.all([nativeBalance(chain, signerAddress), tokenBalanceOf(chain.id, token.mint, signerAddress)]);
        if (alive) setBalance({ coin: c, token: t.balance, decimals: t.decimals });
      } catch {
        try {
          const decimals = await tokenDecimals(chain.id, token.mint);
          if (alive) setBalance((b) => ({ ...b, decimals }));
        } catch {
          if (alive) setProblem("Your balance couldn't be read. Try again in a moment.");
        }
      }
    })();
    return () => {
      alive = false;
    };
  }, [open, signerAddress, chain, token.mint]);

  const decimals = balance.decimals;
  const raw = decimals === null ? null : toUnits(amount, side === "sell" ? decimals : 18);
  const value = Number(amount);

  const ask = useRef(0);
  useEffect(() => {
    if (!signerAddress || raw === null || decimals === null) return;
    const mark = ++ask.current;
    const id = setTimeout(async () => {
      setQuoting(true);
      setProblem(null);
      try {
        const q = await quoteEvmSwap(chain.id, side === "buy" ? NATIVE_TOKEN : token.mint, side === "buy" ? token.mint : NATIVE_TOKEN, raw);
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
    // raw is a bigint: its text is what matters.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [signerAddress, raw?.toString(), decimals, side, chain.id, token.mint]);

  const have = side === "sell" ? balance.token : balance.coin;
  const reserve = GAS_RESERVE[chain.id] ?? 0;
  const tooMuch = have !== null && value > (side === "buy" ? Math.max(0, have - reserve) : have);
  const outDecimals = side === "buy" ? decimals : 18;
  const outAmount = quote && outDecimals !== null ? Number(formatUnits(BigInt(quote.amountOut), outDecimals)) : null;
  const impact = quote?.amountInUsd && quote.amountOutUsd ? Math.max(0, ((quote.amountInUsd - quote.amountOutUsd) / quote.amountInUsd) * 100) : null;
  const impactHigh = (impact ?? 0) >= HIGH_IMPACT_PCT;
  const showQuote = Boolean(signer && raw !== null && quote && !tooMuch && !quoting);
  const canApprove = Boolean(showQuote && !busy && (!impactHigh || agreed) && chain.evmChainId);

  const approve = useCallback(async () => {
    if (!signer || !quote || raw === null || !chain.evmChainId) return;
    setError(null);
    try {
      if (side === "sell") {
        // The router may only move what is being sold: an exact permission, asked for only when the one it has is not enough.
        const allowed = await allowance(chain.id, token.mint, signer.address, quote.routerAddress);
        if (allowed < raw) {
          setBusy("Approve the amount in your wallet");
          const hash = await signer.sendTransaction(approveTx(chain.evmChainId, token.mint, quote.routerAddress, raw));
          setBusy("Waiting for the approval to land");
          if ((await waitForTx(chain.id, hash)) === false) throw new Error("The approval failed on the network. Nothing was sold.");
        }
      }
      setBusy("Waiting for your wallet");
      const tx = await buildEvmSwap(chain.id, quote.route, signer.address, slippage);
      setDone(await signer.sendTransaction({ chainId: chain.evmChainId, to: tx.to, data: tx.data, value: tx.value }));
      onDone();
    } catch (e) {
      const m = e instanceof Error ? e.message : "";
      setError(e instanceof EvmCancelled || /reject|declin|denied|cancel|closed/i.test(m) ? "You declined it in your wallet, so nothing was sent." : m && m.length < 160 ? m : "The swap couldn't be completed. Nothing was sent unless your wallet says so.");
    } finally {
      setBusy(null);
    }
  }, [signer, quote, raw, chain, side, token.mint, slippage, onDone]);

  /** Connects the extension wallet that holds this address, so it can sign here. */
  async function connectExtension() {
    if (!token.wallet) return;
    setConnecting(true);
    setError(null);
    try {
      for (const w of await findEvmWallets()) {
        const accounts = ((await w.provider.request({ method: "eth_requestAccounts" }).catch(() => [])) as string[]) ?? [];
        const match = accounts.find((a) => a.toLowerCase() === token.wallet!.toLowerCase());
        if (match) {
          adoptEvm(injectedSigner(w.provider, match));
          return;
        }
      }
      setError(`No wallet in this browser has ${shortMint(token.wallet)} open. Open that account in your wallet, then try again.`);
    } finally {
      setConnecting(false);
    }
  }

  const choose = (next: Side) => {
    setSide(next);
    setAmount("");
    setQuote(null);
    setProblem(null);
  };
  const pct = (p: number) => have !== null && setAmount(String(Math.floor(have * p * 1e6) / 1e6));
  const unitIn = side === "sell" ? label : coin;
  const unitOut = side === "sell" ? coin : label;
  const doneUrl = done ? txUrl(chain, done) : null;

  return (
    <Modal open={open} onClose={onClose} title={done ? "Trade sent" : `Trade ${label} on ${chain.label}`} className="sm:max-w-lg" chartHref={done ? null : `/token/${token.mint}?chain=${chainId}`}>
      {done ? (
        <div className="flex flex-col gap-4">
          <p className="flex items-center gap-2 text-sm font-bold"><Check className="size-4 text-primary" aria-hidden /> Your wallet approved it and sent it to the network.</p>
          <p className="text-sm leading-relaxed text-muted-foreground">It can take a few seconds to settle. Your positions update after the next sync.</p>
          {doneUrl && (
            <a href={doneUrl} target="_blank" rel="noopener noreferrer" className="inline-flex w-fit items-center gap-1.5 text-sm font-bold text-primary underline underline-offset-4">
              See it on {new URL(doneUrl).hostname.replace(/^www\./, "")} <ExternalLink className="size-4" aria-hidden />
            </a>
          )}
          <div className="flex justify-end">
            <button type="button" onClick={onClose} className="cut-btn cut-btn-solid inline-flex h-11 items-center px-6 text-sm font-bold">Done</button>
          </div>
        </div>
      ) : (
        <div className="flex flex-col gap-5">
          <div className="grid grid-cols-2 gap-2" role="radiogroup" aria-label="Buy or sell">
            {(["buy", "sell"] as const).map((s) => (
              <button key={s} type="button" role="radio" aria-checked={side === s} onClick={() => choose(s)} className={cn("h-10 border text-sm font-bold transition-colors", side === s ? "border-primary bg-primary/10 text-primary" : "border-border text-muted-foreground hover:border-primary/50 hover:text-foreground")}>
                {s === "buy" ? "Buy" : "Sell"}
              </button>
            ))}
          </div>
          <p className="text-sm leading-relaxed text-muted-foreground">
            {side === "sell" ? `Sell ${label} for ${coin} on ${chain.label}.` : `Spend ${coin} to buy ${label} (${shortMint(token.mint)}) on ${chain.label}. Check the address: anyone can make a token with any name.`} Your wallet shows the swap and asks you to approve it. Nothing is sent without that.
          </p>

          <div className={cn("flex flex-col gap-2 border p-3", signer ? "border-primary/30 bg-primary/5" : "border-border")}>
            {signer ? (
              <p className="flex items-center gap-2 text-sm"><Check className="size-4 text-primary" aria-hidden /> Trading from <strong className="font-mono">{shortMint(signer.address)}</strong></p>
            ) : token.wallet ? (
              <>
                <p className="text-sm font-bold">Connect {shortMint(token.wallet)} to continue.</p>
                <button type="button" onClick={() => void connectExtension()} disabled={connecting} className="flex h-9 w-fit items-center gap-2 border border-border px-3 text-sm font-bold transition-colors hover:border-primary/50 disabled:opacity-60">
                  {connecting ? <MarkLoader className="size-4" /> : <Wallet className="size-4" aria-hidden />} Connect your wallet
                </button>
              </>
            ) : (
              <p className="text-sm">Add a wallet of yours on {chain.label} from the Wallets screen to trade here.</p>
            )}
          </div>

          {signer && (
            <>
              <div className="flex flex-col gap-2">
                <label className="flex flex-col gap-2">
                  <span className="flex items-baseline justify-between gap-3 text-sm font-bold">
                    {side === "sell" ? `Amount of ${label} to sell` : `${coin} to spend`}
                    <span className="text-xs font-normal text-muted-foreground">{have === null ? "Reading your balance" : `You have ${fmtAmount(have)} ${unitIn}`}</span>
                  </span>
                  <div className="flex h-11">
                    <Input inputMode="decimal" value={amount} onChange={(e) => { setAmount(e.target.value); setQuote(null); }} placeholder="0" aria-label="Amount" className="h-full min-w-0 flex-1 rounded-none px-3 text-right text-sm tabular-nums" />
                    <span className="grid min-w-16 place-items-center border border-l-0 border-input bg-background/60 px-3 text-xs font-bold text-muted-foreground">{unitIn.slice(0, 8)}</span>
                  </div>
                </label>
                <div className="flex flex-wrap gap-2">
                  {(side === "sell" ? [0.25, 0.5, 0.75, 1] : [0.25, 0.5, 1]).map((p) => (
                    <button key={p} type="button" disabled={!have} onClick={() => (side === "buy" ? have !== null && setAmount(String(Math.floor(Math.max(0, have - reserve) * p * 1e6) / 1e6)) : pct(p))} className="h-8 border border-border px-3 text-xs font-bold text-muted-foreground transition-colors hover:border-primary/50 hover:text-foreground disabled:opacity-50">
                      {p === 1 ? "Max" : `${p * 100}%`}
                    </button>
                  ))}
                </div>
                {side === "buy" && have !== null && have <= reserve ? (
                  <p role="alert" className="text-xs font-bold text-destructive">{`This wallet has ${have > 0 ? "too little" : "no"} ${coin} on ${chain.label} to trade with. Deposit some to it, then try again.`}</p>
                ) : tooMuch && <p role="alert" className="text-xs font-bold text-destructive">{side === "buy" ? `Keep about ${reserve} ${coin} for fees: you can spend up to ${fmtAmount(Math.max(0, (have ?? 0) - reserve))} ${coin}.` : "That is more than the wallet holds."}</p>}
              </div>

              <div className="flex flex-col gap-2">
                <span className="text-sm font-bold">Slippage</span>
                <div className="flex gap-2" role="radiogroup" aria-label="Slippage">
                  {SLIPPAGE_CHOICES.map((b) => (
                    <button key={b} type="button" role="radio" aria-checked={slippage === b} onClick={() => setSlippage(b)} className={cn("h-8 border px-3 text-xs font-bold transition-colors", slippage === b ? "border-primary bg-primary/10 text-primary" : "border-border text-muted-foreground hover:border-primary/50")}>{b / 100}%</button>
                  ))}
                </div>
              </div>

              {quoting && <p role="status" className="flex items-center gap-2 text-sm text-muted-foreground"><MarkLoader className="size-4" /> Getting the price</p>}
              {problem && !quoting && <p role="alert" className="border border-destructive/50 bg-destructive/10 px-3 py-2 text-sm font-bold">{problem}</p>}
              {showQuote && quote && outAmount !== null && (
                <div className="flex flex-col gap-1.5 border border-border bg-background/40 p-3 text-sm">
                  <div className="flex items-center justify-between gap-3"><span className="text-muted-foreground">You pay</span><strong className="tabular-nums">{fmtAmount(value)} {unitIn}</strong></div>
                  <div className="flex items-center justify-between gap-3"><span className="flex items-center gap-1.5 text-muted-foreground"><ArrowDownUp className="size-3.5" aria-hidden /> You get about</span><strong className="tabular-nums">{fmtAmount(outAmount)} {unitOut}{side === "sell" && nativeUsd ? ` (about $${(outAmount * nativeUsd).toFixed(2)})` : ""}</strong></div>
                  <div className="flex items-center justify-between gap-3"><span className="text-muted-foreground">At least, if the price moves {slippage / 100}%</span><span className="tabular-nums">{fmtAmount(outAmount * (1 - slippage / 10_000))} {unitOut}</span></div>
                  {impact !== null && <div className="flex items-center justify-between gap-3"><span className="text-muted-foreground">Price impact</span><span className={cn("tabular-nums", impactHigh && "font-bold text-destructive")}>{impact < 0.01 ? "under 0.01" : impact.toFixed(2)}%</span></div>}
                  {quote.gasUsd !== null && <div className="flex items-center justify-between gap-3"><span className="text-muted-foreground">Network fee, about</span><span className="tabular-nums">${quote.gasUsd < 0.01 ? "0.01" : quote.gasUsd.toFixed(2)}</span></div>}
                  {side === "sell" && <p className="pt-1 text-xs text-muted-foreground">Selling may ask for two approvals: one lets the exchange move exactly this amount, the other is the swap.</p>}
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
              {busy && <MarkLoader className="size-4" />} {busy ?? "Approve in your wallet"}
            </button>
          </div>
        </div>
      )}
    </Modal>
  );
}
