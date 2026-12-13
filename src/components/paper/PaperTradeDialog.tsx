"use client";

import { paperTokenHref } from "@/lib/paper/link.ts";
import { ArrowDownUp, Check, Copy, ExternalLink } from "lucide-react";
import { useTranslations } from "next-intl";
import { useEffect, useMemo, useState } from "react";
import { ChainIcon } from "@/components/kit/ChainIcon";
import { Modal } from "@/components/kit/Modal";
import { Slider } from "@/components/kit/Slider";
import { MarkLoader } from "@/components/MarkLoader";
import { SafetyNotice } from "@/components/safety/Safety";
import { fmtAmount } from "@/components/TradeDialog";
import { TokenLogo } from "@/components/TokenLogo";
import { Input } from "@/components/ui/input";
import { Skeleton } from "@/components/ui/skeleton";
import { useTokenBriefs } from "@/components/useTokenBriefs";
import { shortMint } from "@/lib/format.ts";
import { PAPER_CHAIN, buildTradeTx } from "@/lib/paper/tx";
import { waitForChange } from "@/lib/paper/account";
import { paperError } from "@/lib/paper/messages.ts";
import type { PaperSide } from "@/lib/paper/message.ts";
import type { PaperAccountView } from "@/lib/paper/positions.ts";
import { fetchSignedPrice, stillGood, type SignedPrice } from "@/lib/paper/signedPrice.ts";
import { buyCost, rawToText, rawToWhole, sellProceeds, tokensForSpend, wholeToRaw } from "@/lib/paper/trade.ts";
import { MAX_HOLDINGS, usd } from "@/lib/paper/program.ts";
import { useMoney } from "@/components/SettingsProvider";
import type { ChainId } from "@/lib/chain/chains.ts";
import { fmtCompactUsd, fmtPrice as fmtUsdPrice } from "@/lib/tokens/format.ts";
import type { TokenInfo } from "@/lib/tokens/info.ts";
import { isMint, type TokenHit } from "@/lib/tokens/search.ts";
import { cn } from "@/lib/utils";
import type { WalletSigner } from "@/lib/wallet/standard.ts";

export interface Chosen {
  mint: string;
  symbol: string;
  name: string;
  logo: string | null;
}

const chip = "h-8 border border-border px-3 text-xs font-bold text-muted-foreground transition-colors hover:border-primary/50 hover:text-foreground";

/**
 * Buying or selling in the demo account, laid out like the live trade dialog: Buy or Sell at the top, the account being traded from, how much, what it would give, and one button
 * to approve in your wallet. It trades at the market's real price with demo dollars: the price is signed by the server for this one trade, and the program on the test network
 * checks it. With no token to start from it also has the search for one. A token on another chain (`chain`) trades the same way: the Solana wallet signs, as the account is
 * on Solana's test network. When the account is not opened yet (`opened` false), the first trade opens it in the same transaction.
 */
export function PaperTradeDialog({ startSide, open, onClose, onDone, account, trader, signer, initial, initialAmount, chain = "solana", opened = true }: { startSide: PaperSide; open: boolean; onClose: () => void; onDone: (a: PaperAccountView | null, result?: { side: PaperSide; tokens: number; usd: number }) => void; account: PaperAccountView; /** Whether the account is on the chain yet. */ opened?: boolean; trader: string; signer: WalletSigner; /** A token to start with (the trending card's, or a CoTrader's suggestion). */ initial?: Chosen | null; /** An amount to start with: dollars for a buy; for a sell, whole tokens, or "all". */ initialAmount?: string; /** The chain the token is on: Solana unless said. */ chain?: ChainId }) {
  const t = useTranslations("demo");
  const pp = useTranslations("perps");
  const c = useTranslations("common");
  const onChain = (l: { chain: ChainId }) => l.chain === chain;
  const fmt = useMoney();
  const money = (v: number) => fmt(v, "USD");
  const [side, setSide] = useState<PaperSide>(startSide);
  const [chosen, setChosen] = useState<Chosen | null>(initial ?? null);
  const [text, setText] = useState(initial ? initial.symbol || initial.name : "");
  const [hits, setHits] = useState<TokenHit[]>([]);
  const [amount, setAmount] = useState(() => {
    if (!initialAmount) return "";
    if (initialAmount !== "all") return initialAmount;
    // "All" of what is held of that token.
    const h = account.holdings.find((l) => l.mint === initial?.mint && onChain(l));
    return h ? rawToText(h.amount, h.decimals) : "";
  });
  const [price, setPrice] = useState<SignedPrice | null>(null);
  const [problem, setProblem] = useState<{ mint: string; text: string } | null>(null);
  const [busy, setBusy] = useState(false);
  const [unsafe, setUnsafe] = useState(true);
  const [done, setDone] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [copied, setCopied] = useState(false);
  /** The token's own details (picture, price in dollars, market cap), read once it is chosen. */
  const [info, setInfo] = useState<{ mint: string; value: TokenInfo | null } | null>(null);

  const mint = chosen?.mint ?? null;
  // eslint-disable-next-line react-hooks/exhaustive-deps -- `onChain` only reads `chain`.
  const heldMints = useMemo(() => [...new Set(account.holdings.filter(onChain).map((l) => l.mint))], [account.holdings, chain]);
  const briefs = useTokenBriefs(heldMints, chain);
  const chosenBrief = useTokenBriefs(mint ? [mint] : [], chain)[mint ?? ""];
  const live = price && price.token === mint ? price : null;
  const problemText = problem && problem.mint === mint ? problem.text : null;
  const label = chosen ? chosen.symbol || chosen.name || shortMint(chosen.mint) : "";

  // Buying: a pasted address is the token, and anything else is searched for.
  useEffect(() => {
    const q = text.trim();
    if (side !== "buy" || chosen || q.length < 2 || isMint(q) || chain !== "solana") return;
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
  }, [text, side, chosen, chain]);

  // Who the token is: its picture, price and market cap, for the card at the top of the trade.
  useEffect(() => {
    if (!open || !mint) return;
    let alive = true;
    void (async () => {
      try {
        const res = await fetch(`/api/tokens/${mint}${chain === "solana" ? "" : `?chain=${chain}`}`, { cache: "no-store" });
        const j = (await res.json().catch(() => null)) as { info?: TokenInfo } | null;
        if (alive) setInfo({ mint, value: res.ok ? (j?.info ?? null) : null });
      } catch {
        if (alive) setInfo({ mint, value: null });
      }
    })();
    return () => {
      alive = false;
    };
  }, [open, mint, chain]);
  const details = info && info.mint === mint ? info : null;

  // The signed price for this token and this trade number: read when the token is chosen, and again before it runs out.
  useEffect(() => {
    if (!open || !mint) return;
    let alive = true;
    const load = async () => {
      try {
        const p = await fetchSignedPrice({ mint, side, trader, tradeNumber: account.tradeCount, chain });
        if (alive) {
          setPrice(p);
          setProblem(null);
        }
      } catch (e) {
        if (alive) setProblem({ mint, text: e instanceof Error ? e.message : t("priceUnread") });
      }
    };
    void load();
    const id = setInterval(load, 30_000);
    return () => {
      alive = false;
      clearInterval(id);
    };
  }, [open, mint, side, trader, account.tradeCount, chain, t]);

  const held = useMemo(() => {
    const h = account.holdings.find((l) => l.mint === mint && l.chain === chain);
    return { raw: h?.amount ?? 0n, decimals: h?.decimals ?? live?.decimals ?? 0 };
  }, [account.holdings, mint, live, chain]);

  const noneHeld = side === "sell" && Boolean(chosen) && held.raw === 0n;

  // What the typed amount would do at the signed price.
  const preview = useMemo(() => {
    if (!live) return null;
    if (side === "buy") {
      const spend = wholeToRaw(amount, 6);
      if (!spend) return null;
      const tokens = tokensForSpend(spend, live.price, live.decimals);
      const cost = buyCost(tokens, live.price, live.decimals);
      return { tokens, usd: cost, tooMuch: cost > account.balance, tooSmall: tokens === 0n || cost === 0n };
    }
    const raw = wholeToRaw(amount, held.decimals);
    if (!raw) return null;
    const proceeds = sellProceeds(raw, live.price, held.decimals);
    return { tokens: raw, usd: proceeds, tooMuch: raw > held.raw, tooSmall: proceeds === 0n };
  }, [live, amount, side, account.balance, held]);

  const tooManyLots = side === "buy" && held.raw === 0n && account.holdings.length >= MAX_HOLDINGS;
  const canApprove = Boolean(preview && !preview.tooMuch && !preview.tooSmall && !tooManyLots && !noneHeld && !busy);

  const approve = async () => {
    if (!preview || !mint) return;
    setBusy(true);
    setError(null);
    try {
      const p = live && stillGood(live, 20) ? live : await fetchSignedPrice({ mint, side, trader, tradeNumber: account.tradeCount, chain });
      // Priced again if it was read afresh: a buy spends the same amount at the new price.
      const tokenAmount = side === "buy" ? tokensForSpend(wholeToRaw(amount, 6) ?? 0n, p.price, p.decimals) : preview.tokens;
      const tx = await buildTradeTx({ trader, side, amount: tokenAmount, price: p, init: !opened });
      const signature = await signer.signAndSendTransaction(tx, { chain: PAPER_CHAIN });
      const next = await waitForChange(trader, (a) => !!a && a.tradeCount > account.tradeCount);
      const decimals = side === "buy" ? p.decimals : held.decimals;
      onDone(next, { side, tokens: rawToWhole(tokenAmount, decimals), usd: usd(side === "buy" ? buyCost(tokenAmount, p.price, p.decimals) : sellProceeds(tokenAmount, p.price, held.decimals)) });
      if (next && next.tradeCount > account.tradeCount) setDone(signature);
      else setError(t("sentNotUpdated"));
    } catch (e) {
      setError(paperError(e));
    } finally {
      setBusy(false);
    }
  };

  const title = done ? t("tradeMade") : label ? pp("tradeTitle", { symbol: label }) : pp("trade");
  const choose = (next: PaperSide) => {
    if (next === side) return;
    setSide(next);
    setAmount("");
    setPrice(null);
    setProblem(null);
    setError(null);
  };

  const pick = (c: Chosen) => {
    setChosen(c);
    setAmount("");
    setHits([]);
    setError(null);
  };

  return (
    <Modal open={open} onClose={onClose} title={title} className="sm:max-w-lg" chartHref={!done && chosen ? paperTokenHref(chosen.mint, undefined, chain) : null}>
      {done ? (
        <div className="flex flex-col gap-4">
          <p className="flex items-center gap-2 text-sm font-bold"><Check className="size-4 text-primary" aria-hidden /> {t("approved")}</p>
          <a href={`https://solscan.io/tx/${done}?cluster=devnet`} target="_blank" rel="noopener noreferrer" className="inline-flex w-fit items-center gap-1.5 text-sm font-bold text-primary underline underline-offset-4">
            {t("seeSolscan")} <ExternalLink className="size-4" aria-hidden />
          </a>
          <div className="flex justify-end">
            <button type="button" onClick={onClose} className="cut-btn cut-btn-solid inline-flex h-11 items-center px-6 text-sm font-bold">{c("done")}</button>
          </div>
        </div>
      ) : (
        <div className="flex flex-col gap-5">
          <div className="grid grid-cols-2 gap-2" role="radiogroup" aria-label={t("buyOrSell")}>
            {(["buy", "sell"] as const).map((s) => (
              <button key={s} type="button" role="radio" aria-checked={side === s} onClick={() => choose(s)} className={cn("h-10 border text-sm font-bold transition-colors", side === s ? "border-primary bg-primary/10 text-primary" : "border-border text-muted-foreground hover:border-primary/50 hover:text-foreground")}>
                {s === "buy" ? c("buy") : c("sell")}
              </button>
            ))}
          </div>
          <p className="text-sm text-muted-foreground">
            {side === "sell" ? (chosen ? t("sellFor", { label }) : t("chooseHeld")) : chosen ? t("spendToBuy", { label }) : chain === "solana" ? t("chooseToBuy") : t("openPageToBuy")}
          </p>

          <div className="flex items-center justify-between gap-3 border border-primary/30 bg-primary/5 p-3 text-sm">
            <span className="flex min-w-0 items-center gap-2 whitespace-nowrap"><Check className="size-4 shrink-0 text-primary" aria-hidden /> <span>{opened ? t.rich("accountOpen", { address: shortMint(account.address), b: (chunks) => <strong className="font-mono">{chunks}</strong> }) : t.rich("accountOpens", { m: (chunks) => <span className="text-muted-foreground">{chunks}</span> })}</span></span>
            <span className="hidden shrink-0 text-xs text-muted-foreground sm:inline">{money(usd(account.balance))} to trade</span>
          </div>

          {side === "sell" && !chosen && (
            <div className="flex flex-col gap-2">
              <span className="text-sm font-bold">{t("token")}</span>
              {heldMints.length === 0 ? <p className="text-xs text-muted-foreground">{t("holdNothing")}</p> : heldMints.map((m) => (
                <button key={m} type="button" onClick={() => pick({ mint: m, symbol: briefs[m]?.symbol ?? "", name: briefs[m]?.name ?? "", logo: briefs[m]?.logo ?? null })} aria-pressed={mint === m} className={cn("flex h-11 items-center gap-3 border px-3 text-left text-sm font-bold transition-colors", mint === m ? "border-primary bg-primary/10" : "border-border hover:border-primary/50")}>
                  <TokenLogo from={[briefs[m]]} mint={m} size={24} /> {briefs[m]?.symbol || shortMint(m)} <span className="truncate text-xs font-normal text-muted-foreground">{briefs[m]?.name}</span>
                </button>
              ))}
            </div>
          )}

          {side === "buy" && !chosen && chain === "solana" && (
            <div className="flex flex-col gap-2">
              <label className="flex flex-col gap-2">
                <span className="text-sm font-bold">{t("token")}</span>
                <Input value={text} onChange={(e) => { const v = e.target.value; setText(v); setPrice(null); setChosen(isMint(v.trim()) ? { mint: v.trim(), name: shortMint(v.trim()), symbol: "", logo: null } : null); }} placeholder={t("searchPh")} autoComplete="off" spellCheck={false} className="h-11 rounded-none px-3 text-sm" />
              </label>
              {!chosen && text.trim().length >= 2 && hits.map((h) => (
                <button key={h.mint} type="button" onClick={() => { pick({ mint: h.mint, symbol: h.symbol, name: h.name, logo: h.logo }); setText(h.symbol || h.name); }} className="flex h-11 items-center gap-3 border border-border px-3 text-left text-sm font-bold transition-colors hover:border-primary/50">
                  <TokenLogo from={[h.logo, briefs[h.mint]]} mint={h.mint} size={24} /> {h.symbol} <span className="truncate text-xs font-normal text-muted-foreground">{h.name} · {shortMint(h.mint)}</span>
                </button>
              ))}
            </div>
          )}

          {chosen && (
            <div className="flex flex-col gap-3 border border-border p-3">
              <div className="flex items-center gap-3">
                <TokenLogo from={[details?.value?.logo, chosen.logo, chosenBrief]} mint={chosen.mint} size={44} />
                <div className="flex min-w-0 flex-1 flex-col gap-0.5">
                  <div className="flex min-w-0 items-baseline gap-2">
                    <strong className="truncate text-base">{details?.value?.name || chosen.name || label}</strong>
                    <span className="shrink-0 text-xs font-bold text-muted-foreground">{details?.value?.symbol || chosen.symbol}</span>
                  </div>
                  <span className="flex items-center gap-1 text-xs text-muted-foreground">
                    <ChainIcon chain={chain} className="size-3.5" />
                    <span title={chosen.mint} className="font-mono">{shortMint(chosen.mint)}</span>
                    <button type="button" onClick={() => void navigator.clipboard?.writeText(chosen.mint).then(() => (setCopied(true), setTimeout(() => setCopied(false), 1500)))} aria-label={copied ? t("addressCopied") : t("copyTokenAddress")} title={copied ? c("copied") : chosen.mint} className="grid size-6 place-items-center transition-colors hover:text-foreground">
                      {copied ? <Check className="size-3.5 text-primary" aria-hidden /> : <Copy className="size-3.5" aria-hidden />}
                    </button>
                  </span>
                </div>
                {!initial && (
                  <button type="button" onClick={() => { setChosen(null); setText(""); setPrice(null); setAmount(""); setInfo(null); }} className="shrink-0 text-xs text-muted-foreground underline underline-offset-4 hover:text-foreground">{t("change")}</button>
                )}
              </div>
              <dl className="grid grid-cols-2 gap-3 border-t border-border/60 pt-3 text-sm">
                <div className="flex flex-col gap-0.5">
                  <dt className="text-xs text-muted-foreground">{c("price")}</dt>
                  <dd className="font-bold tabular-nums">{details === null ? <Skeleton className="h-5 w-20" role="status" aria-label={t("readingPrice")} /> : details.value ? fmtUsdPrice(details.value.priceUsd) : t("notFound")}</dd>
                </div>
                <div className="flex flex-col gap-0.5">
                  <dt className="text-xs text-muted-foreground">{t("marketCap")}</dt>
                  <dd className="font-bold tabular-nums">{details === null ? <Skeleton className="h-5 w-20" role="status" aria-label={t("readingCap")} /> : details.value ? fmtCompactUsd(details.value.marketCap) : t("notFound")}</dd>
                </div>
              </dl>
            </div>
          )}

          {chosen && (
            <div className="flex flex-col gap-2">
              <label className="flex flex-col gap-2">
                <span className="flex items-baseline justify-between gap-3 text-sm font-bold">
                  {side === "buy" ? t("dollarsToSpend") : t("amountToSell", { label })}
                  <span className="text-xs font-normal text-muted-foreground">{side === "buy" ? t("youHave", { amount: money(usd(account.balance)) }) : t("youHold", { amount: fmtAmount(rawToWhole(held.raw, held.decimals)), label })}</span>
                </span>
                <div className="flex h-11">
                  <Input inputMode="decimal" value={amount} onChange={(e) => setAmount(e.target.value)} placeholder="0" aria-label={c("amount")} className="h-full min-w-0 flex-1 rounded-none px-3 text-right text-sm tabular-nums" />
                  <span className="grid min-w-16 place-items-center border border-l-0 border-input bg-background/60 px-3 text-xs font-bold text-muted-foreground">{side === "buy" ? "USD" : label.slice(0, 8)}</span>
                </div>
              </label>
              {/* How much of the holding to sell, as a share of it: the slider and the amount follow each other. */}
              {side === "sell" && (
                <div className="flex items-center gap-3">
                  <Slider
                    label={t("shareToSell", { label })}
                    step={1}
                    disabled={held.raw === 0n}
                    value={held.raw > 0n ? Math.min(100, Number(((wholeToRaw(amount, held.decimals) ?? 0n) * 100n) / held.raw)) : 0}
                    onChange={(p) => setAmount(p === 0 ? "" : rawToText(p === 100 ? held.raw : (held.raw * BigInt(p)) / 100n, held.decimals))}
                  />
                  <span className="w-11 shrink-0 text-right text-xs font-bold tabular-nums">{held.raw > 0n ? Math.min(100, Number(((wholeToRaw(amount, held.decimals) ?? 0n) * 100n) / held.raw)) : 0}%</span>
                </div>
              )}
              <div className="flex flex-wrap gap-2">
                {side === "sell"
                  ? [25, 50, 75, 100].map((p) => <button key={p} type="button" onClick={() => setAmount(rawToText((held.raw * BigInt(p)) / 100n, held.decimals))} className={chip}>{p === 100 ? c("max") : `${p}%`}</button>)
                  : [100, 500, 1000].map((v) => <button key={v} type="button" onClick={() => setAmount(String(v))} className={chip}>${v.toLocaleString("en-US")}</button>)}
              </div>
              {preview?.tooMuch && <p role="alert" className="text-xs font-bold text-destructive">{side === "buy" ? t("tooMuchBalance") : t("tooMuchHeld")}</p>}
              {preview?.tooSmall && !preview.tooMuch && <p role="alert" className="text-xs font-bold text-destructive">{t("tooSmall")}</p>}
              {noneHeld && <p role="alert" className="text-xs font-bold text-destructive">You hold none of {label} in your demo account.</p>}
              {tooManyLots && <p role="alert" className="text-xs font-bold text-destructive">You hold the most tokens the account can ({MAX_HOLDINGS}). Sell one first.</p>}
            </div>
          )}

          {chosen && !live && !problemText && <p role="status" className="flex items-center gap-2 text-sm text-muted-foreground"><MarkLoader className="size-4" /> {t("gettingPrice")}</p>}
          {problemText && <p role="alert" className="border border-destructive/50 bg-destructive/10 px-3 py-2 text-sm font-bold">{problemText}</p>}
          {live && preview && !preview.tooMuch && !preview.tooSmall && (
            <div className="flex flex-col gap-1.5 border border-border bg-background/40 p-3 text-sm">
              <div className="flex items-center justify-between gap-3"><span className="text-muted-foreground">{side === "buy" ? t("youPay") : t("youSell")}</span><strong className="tabular-nums">{side === "buy" ? money(usd(preview.usd)) : `${fmtAmount(rawToWhole(preview.tokens, held.decimals))} ${label}`}</strong></div>
              <div className="flex items-center justify-between gap-3"><span className="flex items-center gap-1.5 text-muted-foreground"><ArrowDownUp className="size-3.5" aria-hidden /> {t("youGet")}</span><strong className="tabular-nums">{side === "buy" ? `${fmtAmount(rawToWhole(preview.tokens, live.decimals))} ${label}` : money(usd(preview.usd))}</strong></div>
              <div className="flex items-center justify-between gap-3"><span className="text-muted-foreground">{c("price")}</span><span className="tabular-nums">{t("each", { price: fmtUsdPrice(Number(live.price) / 1e12) })}</span></div>
            </div>
          )}

          {side === "buy" && chosen && <SafetyNotice mint={chosen.mint} chain={chain} onBlocked={setUnsafe} />}
          {error && <p role="alert" className="border border-destructive/50 bg-destructive/10 px-3 py-2 text-sm font-bold">{error}</p>}
          <div className="flex flex-wrap items-center justify-end gap-3 pt-1">
            <button type="button" onClick={onClose} className="inline-flex h-11 items-center px-3 text-sm font-bold underline underline-offset-4 hover:text-primary">{c("cancel")}</button>
            <button type="button" onClick={() => void approve()} disabled={!canApprove || (side === "buy" && unsafe)} className="cut-btn cut-btn-solid inline-flex h-11 items-center gap-2 px-6 text-sm font-bold disabled:opacity-50">
              {busy && <MarkLoader className="size-4" />} {busy ? pp("waitingWallet") : t("proceed")}
            </button>
          </div>
        </div>
      )}
    </Modal>
  );
}
