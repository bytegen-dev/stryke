"use client";

import { useTranslations } from "next-intl";
import { useState } from "react";
import { Segmented } from "@/components/CandleView";
import { Hint } from "@/components/Hint";
import { Section } from "@/components/kit/kit";
import { Modal } from "@/components/kit/Modal";
import { cents, ModeLink, TradeForm, TradeRow, type Side } from "@/components/predict/TradeForm";
import type { usePredict } from "@/components/predict/usePredict";
import { useMoney } from "@/components/SettingsProvider";
import type { SignedPredictPrice } from "@/lib/paper/signedPrice.ts";
import { buildPredictTx, PAPER_CHAIN } from "@/lib/paper/tx.ts";
import { readPredictAccount } from "@/lib/predict/account.ts";
import { MAX_ORDER, stateOf, type PredictMarket } from "@/lib/predict/markets.ts";
import { SHARE_UNIT, sharePrice, sharesFor } from "@/lib/predict/price.ts";

const bytes = (b64: string) => Uint8Array.from(atob(b64), (ch) => ch.charCodeAt(0));

/** Buy or sell YES or NO in one market from the demo account. The server signs Polymarket's price, the wallet signs the order, and the program on devnet keeps the result. */
export function TradeBox({ market, now, predict, initial, onPlaced }: { market: PredictMarket; now: number; predict: ReturnType<typeof usePredict>; /** A buy to start from, as a CoTrader suggested it. */ initial?: { side: Side; amount: number }; /** Called once a trade has gone through. */ onPlaced?: () => void }) {
  const t = useTranslations("predict");
  const cm = useTranslations("common");
  const money = useMoney();
  const { holdings, signer, balance, reload } = predict;
  const [mode, setMode] = useState<"buy" | "sell">("buy");
  const [side, setSide] = useState<Side>(initial?.side ?? "yes");
  const [amount, setAmount] = useState(initial ? String(initial.amount) : "");
  const [done, setDone] = useState<string | null>(null);
  const [problem, setProblem] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [confirming, setConfirming] = useState(false);
  const state = stateOf(market, now);
  const open = state === "open" || state === "soon";
  const held = holdings.find((h) => h.marketId === market.id && h.side === side)?.shares ?? 0;
  const buying = mode === "buy";
  const price = sharePrice(market, side, mode);
  const n = Number(amount);
  const valid = Number.isFinite(n) && n > 0;
  const shares = buying ? (valid ? sharesFor(n, price) : 0) : n;
  const proceeds = valid ? n * price : 0;
  const tooMuch = !buying && valid && n > held + 1e-9;
  const short = buying && valid && balance !== null && n > balance + 1e-9;
  const overMax = buying && valid && n > MAX_ORDER;
  const sideName = market.upDown ? t(side === "yes" ? "up" : "down") : t(side);

  const set = (fn: () => void) => {
    fn();
    setDone(null);
    setProblem(null);
  };

  const submit = async () => {
    if (!valid || !open || busy || !signer) return;
    setConfirming(false);
    setBusy(true);
    setDone(null);
    setProblem(null);
    try {
      const trader = signer.address;
      const account = await readPredictAccount(trader);
      const res = await fetch("/api/paper/predict-price", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ market: market.id, side, action: mode, trader, tradeNumber: account.tradeCount }) });
      const signed = (await res.json().catch(() => ({}))) as { market: string; price: string; expiresAt: number; signer: string; signature: string; message: string; error?: string };
      if (!res.ok) return setProblem(signed.error ?? t("tradeFailed"));
      const quote: SignedPredictPrice = { ...signed, signature: bytes(signed.signature), message: bytes(signed.message) };
      // A sale of everything held sends exactly what the account holds, so no sliver is left behind.
      const count = buying ? sharesFor(n, Number(signed.price) / SHARE_UNIT) : Math.min(n, held);
      const tx = await buildPredictTx({ trader, action: mode, side, shares: BigInt(Math.round(count * SHARE_UNIT)), price: quote, init: !account.opened });
      await signer.signAndSendTransaction(tx, { chain: PAPER_CHAIN });
      setDone(buying ? t("boughtDone", { shares: count.toFixed(2), side: sideName }) : t("soldDone", { amount: money((count * Number(signed.price)) / SHARE_UNIT, "USD") }));
      setAmount("");
      void reload();
      onPlaced?.();
    } catch (e) {
      const text = e instanceof Error ? e.message : "";
      setProblem(/lamports|fee|0x1\b/i.test(text) ? t("needSol") : /reject|declin|cancel|denied/i.test(text) ? t("declined") : t("tradeFailed"));
    } finally {
      setBusy(false);
    }
  };

  const summary = buying ? (
    <>
      <TradeRow label={t("avgPrice")} value={cents(price)} />
      <TradeRow label={t("sharesGet")} value={valid ? shares.toFixed(2) : "-"} />
      <TradeRow label={<Hint text={t("payoutInfo")}>{t("payoutIf", { side: sideName })}</Hint>} value={valid ? money(shares, "USD") : "-"} tone={valid ? "good" : undefined} />
    </>
  ) : (
    <>
      <TradeRow label={t("avgPrice")} value={cents(price)} />
      <TradeRow label={t("youGet")} value={valid && !tooMuch ? money(proceeds, "USD") : "-"} tone={valid && !tooMuch ? "good" : undefined} />
    </>
  );

  return (
    <Section title={t("tradeTitle")} info={t("tradeInfo")}>
      <div className="flex flex-col gap-4 p-4">
        <div className="self-start">
          <Segmented label={t("modeLabel")} value={mode} onChange={(v) => set(() => { setMode(v); setAmount(""); })} options={[{ value: "buy", label: t("buy") }, { value: "sell", label: t("sell") }]} />
        </div>
        <TradeForm
          upDown={market.upDown}
          side={side}
          onSide={(s) => set(() => setSide(s))}
          prices={{ yes: sharePrice(market, "yes", mode), no: sharePrice(market, "no", mode) }}
          amountLabel={buying ? t("toSpend") : t("sharesToSell")}
          note={buying ? (balance !== null ? t("liveBalance", { amount: money(balance, "USD") }) : null) : t("youHold", { shares: held.toFixed(2) })}
          amount={amount}
          onAmount={(v) => set(() => setAmount(v))}
          unit={buying ? "USD" : t("sharesUnit")}
          quick={buying ? undefined : [0.25, 0.5, 1].map((v) => ({ label: `${v * 100}%`, value: String(v === 1 ? held : Math.floor(held * v * 100) / 100) }))}
          rows={summary}
          notices={
            <>
              {tooMuch && <p role="alert" className="text-xs font-bold text-destructive">{t("tooMany", { shares: held.toFixed(2) })}</p>}
              {short && <p role="alert" className="text-xs font-bold text-destructive">{t("notEnough", { amount: money(balance ?? 0, "USD") })}</p>}
              {overMax && <p role="alert" className="text-xs font-bold text-destructive">{t("overMax", { amount: money(MAX_ORDER, "USD") })}</p>}
              {problem && <p role="alert" className="text-xs font-bold text-destructive">{problem}</p>}
              {done && <p role="status" className="text-xs font-bold text-primary">{done}</p>}
            </>
          }
          action={
            !signer
              ? { label: t("connectToTrade"), href: "/wallets" }
              : { label: !open ? t("marketClosed") : buying ? t("buyAction", { side: sideName }) : t("sellAction", { side: sideName }), onClick: () => setConfirming(true), disabled: !valid || !open || tooMuch || short || overMax || busy || (!buying && held <= 0), busy }
          }
        />
      </div>
      <ModeLink mode="demo" id={market.id} upDown={market.upDown} />
      <Modal open={confirming} onClose={() => setConfirming(false)} title={buying ? t("confirmBuyTitle") : t("confirmSellTitle")}>
        <div className="flex flex-col gap-4">
          <dl className="flex flex-col gap-2 border border-border bg-background/40 p-3 text-sm">
            <TradeRow label={buying ? t("toSpend") : t("sharesToSell")} value={buying ? money(n || 0, "USD") : (n || 0).toFixed(2)} />
            {summary}
          </dl>
          <p className="text-sm text-muted-foreground text-pretty">{t("confirmPractice")}</p>
          <button type="button" onClick={() => void submit()} className="cut-btn cut-btn-solid inline-flex h-11 w-full items-center justify-center gap-2 text-sm font-bold">{cm("confirm")}</button>
          <button type="button" onClick={() => setConfirming(false)} className="w-fit self-center text-sm font-bold underline underline-offset-4 hover:text-primary">{cm("cancel")}</button>
        </div>
      </Modal>
    </Section>
  );
}
