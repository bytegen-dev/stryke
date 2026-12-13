"use client";

import { useTranslations } from "next-intl";
import { useEffect, useState } from "react";
import { Modal } from "@/components/kit/Modal";
import { cents, TradeForm, TradeRow, type Side } from "@/components/predict/TradeForm";
import { useJupiterWallet } from "@/components/perps/useJupiterWallet";
import { useMoney } from "@/components/SettingsProvider";
import { MIN_ORDER_USD, type LiveEvent, type LiveMarket } from "@/lib/predict/live.ts";

/**
 * Buying YES or NO in one live market with real USDC from the wallet the person trades from. They choose a side and an amount, see what a win would pay, and approve one
 * transaction in their own wallet; nothing is sent without that, and nothing here holds a key. Jupiter fills the order on the underlying market after it lands.
 */
export function LiveTradeDialog({ open, onClose, ...form }: { open: boolean; onClose: () => void } & Parameters<typeof LiveTradeForm>[0]) {
  const { event, market } = form;
  const title = market.title && market.title !== event.title ? `${event.title}: ${market.title}` : event.title;
  return (
    <Modal open={open} onClose={onClose} title={title}>
      <div className="flex flex-col gap-4">
        <LiveTradeForm {...form} />
      </div>
    </Modal>
  );
}

/** The live order form itself, shown on a market's page and in the dialog. */
export function LiveTradeForm({ market, initial, onPlaced, closed }: { event: LiveEvent; market: LiveMarket; /** A side and an amount to start with, such as a CoTrader's suggestion. */
  initial?: { side: Side; amount: number }; /** Called once the order has been sent from the wallet. */ onPlaced?: () => void; /** The market has stopped trading. */ closed?: boolean }) {
  const t = useTranslations("predict");
  const money = useMoney();
  const { signer, address } = useJupiterWallet();
  const [side, setSide] = useState<Side>(initial?.side ?? "yes");
  const [amount, setAmount] = useState(initial && initial.amount > 0 ? String(initial.amount) : "");
  const [busy, setBusy] = useState(false);
  const [problem, setProblem] = useState<string | null>(null);
  const [done, setDone] = useState(false);
  const [have, setHave] = useState<{ usdc: number; max: number } | null>(null);
  useEffect(() => {
    if (!address) return;
    let alive = true;
    const id = setTimeout(() => {
      setHave(null);
      fetch(`/api/predict/live/balance?wallet=${address}`, { cache: "no-store" })
        .then((r) => (r.ok ? r.json() : null))
        .then((j: { usdc: number; maxOrderUsd: number } | null) => alive && j && setHave({ usdc: j.usdc, max: j.maxOrderUsd }))
        .catch(() => {});
    }, 0);
    return () => {
      alive = false;
      clearTimeout(id);
    };
  }, [address, done]);

  const price = side === "yes" ? market.yes : market.no;
  const n = amount.trim() === "" ? NaN : Number(amount);
  const short = have !== null && Number.isFinite(n) && n > have.usdc;
  const valid = Number.isFinite(n) && n >= MIN_ORDER_USD && !short;
  const payout = valid && price > 0 ? n / price : null;
  const sideName = side === "yes" ? t("yes") : t("no");

  const submit = async () => {
    if (!valid || busy || !signer || !address) return;
    setBusy(true);
    setProblem(null);
    setDone(false);
    try {
      const res = await fetch("/api/predict/live/order", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ wallet: address, marketId: market.id, side, dollars: n }) });
      const built = (await res.json().catch(() => ({}))) as { tx?: string; error?: string };
      if (!res.ok || !built.tx) {
        setProblem(built.error ?? t("liveFailed"));
        return;
      }
      try {
        await signer.signAndSendTransaction(Uint8Array.from(atob(built.tx), (ch) => ch.charCodeAt(0)));
      } catch {
        setProblem(t("declined"));
        return;
      }
      setDone(true);
      setAmount("");
      onPlaced?.();
    } catch {
      setProblem(t("liveFailed"));
    } finally {
      setBusy(false);
    }
  };

  return (
    <>
      <p className="text-sm text-muted-foreground text-pretty">{t("liveReal")}</p>
      <TradeForm
        side={side}
        onSide={setSide}
        prices={{ yes: market.yes, no: market.no }}
        amountLabel={t("liveAmount")}
        note={signer && (
          <span className="flex items-baseline gap-2">
            {have === null ? t("liveReading") : t("liveBalance", { amount: money(have.usdc, "USD") })}
            {have !== null && have.usdc >= MIN_ORDER_USD && (
              <button type="button" onClick={() => setAmount(String(Math.floor(Math.min(have.usdc, have.max) * 100) / 100))} className="font-bold text-foreground underline underline-offset-4 hover:text-primary">{t("liveMax")}</button>
            )}
          </span>
        )}
        amount={amount}
        onAmount={setAmount}
        unit="USDC"
        rows={
          <>
            <TradeRow label={t("avgPrice")} value={cents(price)} />
            <TradeRow label={t("sharesGet")} value={payout != null ? payout.toFixed(2) : "-"} />
            <TradeRow label={t("payoutIf", { side: sideName })} value={payout != null ? money(payout, "USD") : "-"} tone={payout != null ? "good" : undefined} />
          </>
        }
        notices={
          <>
            <p className="text-xs text-muted-foreground">{t("liveMin", { min: money(MIN_ORDER_USD, "USD") })}</p>
            {short && <p role="alert" className="text-xs font-bold text-destructive text-pretty">{t("liveShort")}</p>}
            {problem && <p role="alert" className="text-xs font-bold text-destructive text-pretty">{problem}</p>}
            {done && <p role="status" className="text-xs font-bold text-primary text-pretty">{t("liveSent")}</p>}
          </>
        }
        action={!signer ? { label: t("liveConnect"), href: "/wallets" } : { label: closed ? t("marketClosed") : t("buyAction", { side: sideName }), onClick: () => void submit(), disabled: !valid || busy || Boolean(closed), busy }}
      />
    </>
  );
}
