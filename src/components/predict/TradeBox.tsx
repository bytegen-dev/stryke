"use client";

import { HardDrive, Link2 } from "lucide-react";
import { useTranslations } from "next-intl";
import { useMemo, useState } from "react";
import { Segmented } from "@/components/CandleView";
import { Hint } from "@/components/Hint";
import { Modal } from "@/components/kit/Modal";
import { MarkLoader } from "@/components/MarkLoader";
import { Section } from "@/components/kit/kit";
import type { usePredict } from "@/components/predict/usePredict";
import { useMoney } from "@/components/SettingsProvider";
import { Input } from "@/components/ui/input";
import { PAPER_CHAIN } from "@/lib/paper/tx.ts";
import { poolAt, stateOf, type PredictMarket } from "@/lib/predict/markets.ts";
import { priceYes, quoteBuy, quoteSell } from "@/lib/predict/pmamm.ts";
import { buildBuyTx, buildSellTx } from "@/lib/predict/trade.ts";
import { cn } from "@/lib/utils";

const pct = (n: number) => `${Math.round(n * 100)}%`;
const cents = (n: number) => `${(n * 100).toFixed(1)}¢`;

/** Buy or sell YES or NO in one market, with what it would cost, what it pays, and how far the chance moves. On a chain market the wallet signs it; on a practice one it is kept in this browser. */
export function TradeBox({ market, now, predict, initial, onPlaced }: { market: PredictMarket; now: number; predict: ReturnType<typeof usePredict>; /** A buy to start from, as a CoTrader suggested it. */ initial?: { side: "yes" | "no"; amount: number }; /** Called once a trade has gone through. */ onPlaced?: () => void }) {
  const t = useTranslations("predict");
  const cm = useTranslations("common");
  const money = useMoney();
  const { holdings, record, signer, pusd, reload } = predict;
  const onChain = Boolean(market.chain);
  const [mode, setMode] = useState<"buy" | "sell">("buy");
  const [side, setSide] = useState<"yes" | "no">(initial?.side ?? "yes");
  const [amount, setAmount] = useState(initial ? String(initial.amount) : "");
  const [done, setDone] = useState<string | null>(null);
  const [problem, setProblem] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [getting, setGetting] = useState(false);
  const [confirming, setConfirming] = useState(false);
  const pool = useMemo(() => poolAt(market, now), [market, now]);
  const state = stateOf(market, now);
  const open = state === "open" || state === "soon";
  const held = holdings.find((h) => h.marketId === market.id && h.side === side)?.shares ?? 0;
  const n = Number(amount.replace(",", "."));
  const valid = Number.isFinite(n) && n > 0;
  const chance = priceYes(pool);
  const price = side === "yes" ? chance : 1 - chance;
  const buy = useMemo(() => (valid && mode === "buy" ? quoteBuy(pool, side, n) : null), [valid, mode, pool, side, n]);
  const out = useMemo(() => (valid && mode === "sell" ? quoteSell(pool, side, Math.min(n, held)) : null), [valid, mode, pool, side, n, held]);
  const tooMuch = mode === "sell" && valid && n > held + 1e-9;
  const noFunds = onChain && mode === "buy" && valid && pusd !== null && n > pusd + 1e-9;
  const needWallet = onChain && !signer;
  const after = buy?.after ?? out?.after ?? chance;
  const impact = buy?.impact ?? out?.impact ?? 0;
  const sideName = side === "yes" ? t("yes") : t("no");

  const reset = () => {
    setDone(null);
    setProblem(null);
  };
  const set = (fn: () => void) => {
    fn();
    reset();
  };

  const submit = async () => {
    if (!valid || !open || busy) return;
    setConfirming(false);
    reset();
    try {
      if (buy) {
        if (onChain) {
          if (!signer) return;
          setBusy(true);
          await signer.signAndSendTransaction(await buildBuyTx({ trader: signer.address, market, side, spend: n, shares: buy.shares }), { chain: PAPER_CHAIN });
        }
        record.add({ marketId: market.id, side, shares: buy.shares, cost: n });
        setDone(t("boughtDone", { shares: buy.shares.toFixed(2), side: sideName }));
      } else if (out && !tooMuch) {
        if (onChain) {
          if (!signer) return;
          setBusy(true);
          await signer.signAndSendTransaction(await buildSellTx({ trader: signer.address, market, side, give: n - out.proceeds, proceeds: out.proceeds }), { chain: PAPER_CHAIN });
        }
        record.sell(market.id, side, n);
        setDone(t("soldDone", { amount: money(out.proceeds, "USD") }));
      }
      setAmount("");
      if (onChain) void reload();
      if (buy || (out && !tooMuch)) onPlaced?.();
    } catch (e) {
      const text = e instanceof Error ? e.message : "";
      setProblem(/insufficient|0x1\b|lamports|fee/i.test(text) ? t("needSol") : /slippage|min.?output|0x1772|too little/i.test(text) ? t("priceMoved") : /reject|declin|cancel|denied/i.test(text) ? t("declined") : t("tradeFailed"));
    } finally {
      setBusy(false);
    }
  };

  const getPusd = async () => {
    if (!signer || getting) return;
    setGetting(true);
    reset();
    try {
      const r = await fetch("/api/predict/faucet", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ wallet: signer.address }) });
      const j = (await r.json().catch(() => ({}))) as { dollars?: number; error?: string };
      if (r.ok && j.dollars) {
        setDone(t("gotPusd", { amount: money(j.dollars, "USD") }));
        void reload();
      } else setProblem(j.error ?? t("pusdOff"));
    } catch {
      setProblem(t("pusdOff"));
    } finally {
      setGetting(false);
    }
  };

  return (
    <Section title={t("tradeTitle")} info={t("tradeInfo")}>
      <div className="flex flex-col gap-4 p-4">
        <div className="self-start">
          <Segmented label={t("modeLabel")} value={mode} onChange={(v) => set(() => { setMode(v); setAmount(""); })} options={[{ value: "buy", label: t("buy") }, { value: "sell", label: t("sell") }]} />
        </div>
        <div role="radiogroup" aria-label={t("sideLabel")} className="grid grid-cols-2 gap-2">
          {(["yes", "no"] as const).map((s) => {
            const p = s === "yes" ? chance : 1 - chance;
            const on = side === s;
            return (
              <button key={s} type="button" role="radio" aria-checked={on} onClick={() => set(() => setSide(s))} className={cn("flex h-14 flex-col items-start justify-center border px-3 text-left transition-colors", on ? (s === "yes" ? "border-primary bg-primary/10 text-primary" : "border-accent bg-accent/10 text-accent") : "border-border text-muted-foreground hover:border-primary/50 hover:text-foreground")}>
                <span className="text-sm font-bold">{s === "yes" ? t("yes") : t("no")}</span>
                <span className="text-xs tabular-nums">{cents(p)}</span>
              </button>
            );
          })}
        </div>
        <label className="flex flex-col gap-2">
          <span className="flex items-baseline justify-between gap-3 text-sm font-bold">
            {mode === "buy" ? t("toSpend") : t("sharesToSell")}
            {mode === "sell" ? (
              <span className="text-xs font-normal text-muted-foreground">{t("youHold", { shares: held.toFixed(2) })}</span>
            ) : onChain && pusd !== null ? (
              <span className="text-xs font-normal text-muted-foreground">{t("youHavePusd", { amount: money(pusd, "USD") })}</span>
            ) : null}
          </span>
          <div className="flex h-11">
            <Input inputMode="decimal" value={amount} onChange={(e) => set(() => setAmount(e.target.value))} placeholder="0" aria-label={cm("amount")} className="h-full min-w-0 flex-1 rounded-none px-3 text-right text-sm tabular-nums" />
            <span className="grid min-w-16 place-items-center border border-l-0 border-input bg-background/60 px-3 text-xs font-bold text-muted-foreground">{mode === "buy" ? (onChain ? "pUSD" : "USD") : t("sharesUnit")}</span>
          </div>
        </label>
        <div className="flex flex-wrap gap-2">
          {mode === "buy"
            ? [10, 50, 100, 250].map((v) => <button key={v} type="button" onClick={() => set(() => setAmount(String(v)))} className="h-8 border border-border px-3 text-xs font-bold text-muted-foreground transition-colors hover:border-primary/50 hover:text-foreground">{money(v, "USD")}</button>)
            : held > 0 && [0.25, 0.5, 1].map((v) => <button key={v} type="button" onClick={() => set(() => setAmount((Math.floor(held * v * 100) / 100).toFixed(2)))} className="h-8 border border-border px-3 text-xs font-bold text-muted-foreground transition-colors hover:border-primary/50 hover:text-foreground">{v === 1 ? cm("max") : `${v * 100}%`}</button>)}
        </div>
        {tooMuch && <p role="alert" className="text-xs font-bold text-destructive">{t("tooMany", { shares: held.toFixed(2) })}</p>}
        {noFunds && <p role="alert" className="text-xs font-bold text-destructive">{t("notEnoughPusd", { amount: money(pusd ?? 0, "USD") })}</p>}
        <dl className="flex flex-col gap-2 border border-border bg-background/40 p-3 text-sm">
          {mode === "buy" ? (
            <>
              <Row label={t("avgPrice")} value={buy ? cents(buy.avgPrice) : cents(price)} />
              <Row label={t("sharesGet")} value={buy ? buy.shares.toFixed(2) : "-"} />
              <Row label={<Hint text={t("payoutInfo")}>{t("payoutIf", { side: sideName })}</Hint>} value={buy ? money(buy.payout, "USD") : "-"} tone={buy ? "good" : undefined} />
            </>
          ) : (
            <>
              <Row label={t("avgPrice")} value={out ? cents(out.avgPrice) : cents(price)} />
              <Row label={t("youGet")} value={out && !tooMuch ? money(out.proceeds, "USD") : "-"} tone={out && !tooMuch ? "good" : undefined} />
            </>
          )}
          <Row label={<Hint text={t("impactInfo")}>{t("chanceMoves")}</Hint>} value={valid && !tooMuch ? `${pct(chance)} → ${pct(after)}` : pct(chance)} tone={impact > 0.1 ? "bad" : undefined} />
        </dl>
        <button type="button" onClick={() => setConfirming(true)} disabled={!valid || !open || tooMuch || noFunds || needWallet || busy || (mode === "sell" && held <= 0)} className="cut-btn cut-btn-solid inline-flex h-11 items-center justify-center gap-2 whitespace-nowrap px-6 text-sm font-bold disabled:opacity-50">
          {busy && <MarkLoader className="size-4" />}
          {!open ? t("marketClosed") : mode === "buy" ? t("buyAction", { side: sideName }) : t("sellAction", { side: sideName })}
        </button>
        {needWallet && <p className="text-xs text-muted-foreground">{t("connectToTrade")}</p>}
        <p className="flex items-start gap-2 text-xs leading-relaxed text-muted-foreground">
          {onChain ? <Link2 className="mt-0.5 size-3.5 shrink-0 text-primary" aria-hidden /> : <HardDrive className="mt-0.5 size-3.5 shrink-0" aria-hidden />}
          <span>{t(onChain ? "recordOnChain" : "recordLocal")}</span>
        </p>
        {onChain && signer && pusd !== null && pusd < 1 && (
          <button type="button" onClick={() => void getPusd()} disabled={getting} className="w-fit text-sm font-bold underline underline-offset-4 hover:text-primary disabled:opacity-50">
            {getting ? t("gettingPusd") : t("getPusd")}
          </button>
        )}
        {problem && <p role="alert" className="text-xs font-bold text-destructive">{problem}</p>}
        {done && <p role="status" className="text-xs font-bold text-primary">{done}</p>}
      </div>
      <Modal open={confirming} onClose={() => setConfirming(false)} title={mode === "buy" ? t("confirmBuyTitle") : t("confirmSellTitle")}>
        <div className="flex flex-col gap-4">
          <dl className="flex flex-col gap-2 border border-border bg-background/40 p-3 text-sm">
            <Row label={sideName} value={cents(price)} />
            {mode === "buy" ? (
              <>
                <Row label={t("toSpend")} value={money(n, "USD")} />
                <Row label={t("sharesGet")} value={buy ? buy.shares.toFixed(2) : "-"} />
                <Row label={t("payoutIf", { side: sideName })} value={buy ? money(buy.payout, "USD") : "-"} tone="good" />
              </>
            ) : (
              <>
                <Row label={t("sharesToSell")} value={n.toFixed(2)} />
                <Row label={t("youGet")} value={out ? money(out.proceeds, "USD") : "-"} tone="good" />
              </>
            )}
          </dl>
          <p className="text-sm text-muted-foreground text-pretty">{t("confirmPractice")}</p>
          <button type="button" onClick={() => void submit()} className="cut-btn cut-btn-solid inline-flex h-11 w-full items-center justify-center gap-2 text-sm font-bold">{cm("confirm")}</button>
          <button type="button" onClick={() => setConfirming(false)} className="w-fit self-center text-sm font-bold underline underline-offset-4 hover:text-primary">{cm("cancel")}</button>
        </div>
      </Modal>
    </Section>
  );
}

function Row({ label, value, tone }: { label: React.ReactNode; value: string; tone?: "good" | "bad" }) {
  return (
    <div className="flex items-baseline justify-between gap-3">
      <dt className="text-muted-foreground">{label}</dt>
      <dd className={cn("font-bold tabular-nums", tone === "good" && "text-primary", tone === "bad" && "text-destructive")}>{value}</dd>
    </div>
  );
}
