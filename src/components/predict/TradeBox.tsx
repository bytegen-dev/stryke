"use client";

import { useTranslations } from "next-intl";
import { useMemo, useState } from "react";
import { Segmented } from "@/components/CandleView";
import { Hint } from "@/components/Hint";
import { Section } from "@/components/kit/kit";
import { usePredictPositions } from "@/components/predict/usePredictPositions";
import { useMoney } from "@/components/SettingsProvider";
import { Input } from "@/components/ui/input";
import { poolAt, stateOf, type PredictMarket } from "@/lib/predict/markets.ts";
import { priceYes, quoteBuy, quoteSell } from "@/lib/predict/pmamm.ts";
import { cn } from "@/lib/utils";

const pct = (n: number) => `${Math.round(n * 100)}%`;
const cents = (n: number) => `${(n * 100).toFixed(1)}¢`;

/** Buy or sell YES or NO in one market, with what it would cost, what it pays, and how far the chance moves. */
export function TradeBox({ market, now }: { market: PredictMarket; now: number }) {
  const t = useTranslations("predict");
  const cm = useTranslations("common");
  const money = useMoney();
  const { positions, add, sell } = usePredictPositions();
  const [mode, setMode] = useState<"buy" | "sell">("buy");
  const [side, setSide] = useState<"yes" | "no">("yes");
  const [amount, setAmount] = useState("");
  const [done, setDone] = useState<string | null>(null);
  const pool = useMemo(() => poolAt(market, now), [market, now]);
  const open = stateOf(market, now) === "open" || stateOf(market, now) === "soon";
  const held = positions.find((p) => p.marketId === market.id && p.side === side)?.shares ?? 0;
  const n = Number(amount.replace(",", "."));
  const valid = Number.isFinite(n) && n > 0;
  const chance = priceYes(pool);
  const price = side === "yes" ? chance : 1 - chance;
  const buy = useMemo(() => (valid && mode === "buy" ? quoteBuy(pool, side, n) : null), [valid, mode, pool, side, n]);
  const out = useMemo(() => (valid && mode === "sell" ? quoteSell(pool, side, Math.min(n, held)) : null), [valid, mode, pool, side, n, held]);
  const tooMuch = mode === "sell" && valid && n > held + 1e-9;
  const after = buy?.after ?? out?.after ?? chance;
  const impact = buy?.impact ?? out?.impact ?? 0;

  const submit = () => {
    if (!valid || !open) return;
    if (buy) {
      add({ marketId: market.id, side, shares: buy.shares, cost: n });
      setDone(t("boughtDone", { shares: buy.shares.toFixed(2), side: side === "yes" ? t("yes") : t("no") }));
    } else if (out && !tooMuch) {
      sell(market.id, side, n);
      setDone(t("soldDone", { amount: money(out.proceeds, "USD") }));
    }
    setAmount("");
  };
  const set = (fn: () => void) => { fn(); setDone(null); };

  return (
    <Section title={t("tradeTitle")} info={t("tradeInfo")}>
      <div className="flex flex-col gap-4 p-4">
        <Segmented label={t("modeLabel")} value={mode} onChange={(v) => set(() => { setMode(v); setAmount(""); })} options={[{ value: "buy", label: t("buy") }, { value: "sell", label: t("sell") }]} />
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
            {mode === "sell" && <span className="text-xs font-normal text-muted-foreground">{t("youHold", { shares: held.toFixed(2) })}</span>}
          </span>
          <div className="flex h-11">
            <Input inputMode="decimal" value={amount} onChange={(e) => set(() => setAmount(e.target.value))} placeholder="0" aria-label={cm("amount")} className="h-full min-w-0 flex-1 rounded-none px-3 text-right text-sm tabular-nums" />
            <span className="grid min-w-16 place-items-center border border-l-0 border-input bg-background/60 px-3 text-xs font-bold text-muted-foreground">{mode === "buy" ? "USD" : t("sharesUnit")}</span>
          </div>
        </label>
        <div className="flex flex-wrap gap-2">
          {mode === "buy"
            ? [10, 50, 100, 250].map((v) => <button key={v} type="button" onClick={() => set(() => setAmount(String(v)))} className="h-8 border border-border px-3 text-xs font-bold text-muted-foreground transition-colors hover:border-primary/50 hover:text-foreground">{money(v, "USD")}</button>)
            : held > 0 && [0.25, 0.5, 1].map((v) => <button key={v} type="button" onClick={() => set(() => setAmount((held * v).toFixed(2)))} className="h-8 border border-border px-3 text-xs font-bold text-muted-foreground transition-colors hover:border-primary/50 hover:text-foreground">{v === 1 ? cm("max") : `${v * 100}%`}</button>)}
        </div>
        {tooMuch && <p role="alert" className="text-xs font-bold text-destructive">{t("tooMany", { shares: held.toFixed(2) })}</p>}
        <dl className="flex flex-col gap-2 border border-border bg-background/40 p-3 text-sm">
          {mode === "buy" ? (
            <>
              <Row label={t("avgPrice")} value={buy ? cents(buy.avgPrice) : cents(price)} />
              <Row label={t("sharesGet")} value={buy ? buy.shares.toFixed(2) : "-"} />
              <Row label={<Hint text={t("payoutInfo")}>{t("payoutIf", { side: side === "yes" ? t("yes") : t("no") })}</Hint>} value={buy ? money(buy.payout, "USD") : "-"} tone={buy ? "good" : undefined} />
            </>
          ) : (
            <>
              <Row label={t("avgPrice")} value={out ? cents(out.avgPrice) : cents(price)} />
              <Row label={t("youGet")} value={out && !tooMuch ? money(out.proceeds, "USD") : "-"} tone={out && !tooMuch ? "good" : undefined} />
            </>
          )}
          <Row label={<Hint text={t("impactInfo")}>{t("chanceMoves")}</Hint>} value={valid && !tooMuch ? `${pct(chance)} → ${pct(after)}` : pct(chance)} tone={impact > 0.1 ? "bad" : undefined} />
        </dl>
        <button type="button" onClick={submit} disabled={!valid || !open || tooMuch || (mode === "sell" && held <= 0)} className="cut-btn cut-btn-solid inline-flex h-11 items-center justify-center whitespace-nowrap px-6 text-sm font-bold disabled:opacity-50">
          {!open ? t("marketClosed") : mode === "buy" ? t("buyAction", { side: side === "yes" ? t("yes") : t("no") }) : t("sellAction", { side: side === "yes" ? t("yes") : t("no") })}
        </button>
        {done && <p role="status" className="text-xs font-bold text-primary">{done}</p>}
      </div>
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
