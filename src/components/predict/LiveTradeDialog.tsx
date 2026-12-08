"use client";

import Link from "next/link";
import { useTranslations } from "next-intl";
import { useEffect, useState } from "react";
import { Modal } from "@/components/kit/Modal";
import { MarkLoader } from "@/components/MarkLoader";
import { useJupiterWallet } from "@/components/perps/useJupiterWallet";
import { useMoney } from "@/components/SettingsProvider";
import { Input } from "@/components/ui/input";
import { MIN_ORDER_USD, type LiveEvent, type LiveMarket } from "@/lib/predict/live.ts";
import { cn } from "@/lib/utils";

type Side = "yes" | "no";

/**
 * Buying YES or NO in one live market with real USDC from the wallet the person trades from. They choose a side and an amount, see what a win would pay, and approve one
 * transaction in their own wallet; nothing is sent without that, and nothing here holds a key. Jupiter fills the order on the underlying market after it lands.
 */
export function LiveTradeDialog({ open, onClose, event, market, initial, onPlaced }: { open: boolean; onClose: () => void; event: LiveEvent; market: LiveMarket; /** A side and an amount to start with, such as a CoTrader's suggestion. */ initial?: { side: Side; amount: number }; /** Called once the order has been sent from the wallet. */ onPlaced?: () => void }) {
  const t = useTranslations("predict");
  const money = useMoney();
  const { signer, address } = useJupiterWallet();
  const [side, setSide] = useState<Side>("yes");
  const [amount, setAmount] = useState("");
  const [busy, setBusy] = useState(false);
  const [problem, setProblem] = useState<string | null>(null);
  const [done, setDone] = useState(false);
  const [have, setHave] = useState<{ usdc: number; max: number } | null>(null);
  useEffect(() => {
    if (!open || !address) return;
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
  }, [open, address, done]);

  const startSide = initial?.side ?? "yes";
  const startAmount = initial && initial.amount > 0 ? String(initial.amount) : "";
  // Each time it opens it starts clean.
  useEffect(() => {
    if (!open) return;
    const id = setTimeout(() => {
      setSide(startSide);
      setAmount(startAmount);
      setProblem(null);
      setDone(false);
    }, 0);
    return () => clearTimeout(id);
  }, [open, startSide, startAmount]);

  const price = side === "yes" ? market.yes : market.no;
  const n = amount.trim() === "" ? NaN : Number(amount);
  const short = have !== null && Number.isFinite(n) && n > have.usdc;
  const valid = Number.isFinite(n) && n >= MIN_ORDER_USD && !short;
  const payout = valid && price > 0 ? n / price : null;
  const sideName = side === "yes" ? t("yes") : t("no");
  const title = market.title && market.title !== event.title ? `${event.title}: ${market.title}` : event.title;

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
    <Modal open={open} onClose={onClose} title={title}>
      <div className="flex flex-col gap-4">
        <p className="text-sm text-muted-foreground text-pretty">{t("liveReal")}</p>
        <div role="radiogroup" aria-label={t("sideLabel")} className="grid grid-cols-2 gap-2">
          {(["yes", "no"] as const).map((s) => {
            const p = s === "yes" ? market.yes : market.no;
            return (
              <button key={s} type="button" role="radio" aria-checked={side === s} onClick={() => setSide(s)} className={cn("flex flex-col items-start gap-0.5 border px-3 py-2.5 text-left transition-colors", side === s ? (s === "yes" ? "border-primary bg-primary/10 text-primary" : "border-accent bg-accent/10 text-accent") : "border-border hover:border-foreground/30")}>
                <span className="text-sm font-bold">{s === "yes" ? t("yes") : t("no")}</span>
                <span className="text-xs tabular-nums">{(p * 100).toFixed(1)}¢</span>
              </button>
            );
          })}
        </div>
        <label className="flex flex-col gap-1.5">
          <span className="flex items-baseline justify-between gap-3">
            <span className="text-sm font-bold">{t("liveAmount")}</span>
            {signer && (
              <span className="flex items-baseline gap-2 text-xs text-muted-foreground">
                {have === null ? t("liveReading") : t("liveBalance", { amount: money(have.usdc, "USD") })}
                {have !== null && have.usdc >= MIN_ORDER_USD && (
                  <button type="button" onClick={() => setAmount(String(Math.floor(Math.min(have.usdc, have.max) * 100) / 100))} className="font-bold text-foreground underline underline-offset-4 hover:text-primary">{t("liveMax")}</button>
                )}
              </span>
            )}
          </span>
          <Input inputMode="decimal" value={amount} onChange={(e) => setAmount(e.target.value.replace(/[^0-9.]/g, ""))} placeholder={String(MIN_ORDER_USD)} className="h-11 rounded-none" />
          <span className="text-xs text-muted-foreground">{t("liveMin", { min: money(MIN_ORDER_USD, "USD") })}</span>
        </label>
        {payout != null && (
          <p className="flex items-baseline justify-between gap-3 border border-border bg-secondary px-3 py-2 text-sm">
            <span className="text-muted-foreground">{t("payoutIf", { side: sideName })}</span>
            <span className="font-bold tabular-nums">{money(payout, "USD")}</span>
          </p>
        )}
        {short && <p role="alert" className="text-sm text-destructive text-pretty">{t("liveShort")}</p>}
        {problem && <p role="alert" className="text-sm text-destructive text-pretty">{problem}</p>}
        {done && <p role="status" className="text-sm text-primary text-pretty">{t("liveSent")}</p>}
        {!signer ? (
          <Link href="/wallets" className="inline-flex h-11 items-center justify-center px-1 text-sm font-bold underline underline-offset-4 hover:text-primary">
            {t("liveConnect")}
          </Link>
        ) : (
          <button type="button" onClick={submit} disabled={!valid || busy} className="cut-btn cut-btn-solid inline-flex h-11 w-full items-center justify-center gap-2 text-sm font-bold">
            {busy && <MarkLoader className="size-4" />}
            {t("buyAction", { side: sideName })}
          </button>
        )}
      </div>
    </Modal>
  );
}
