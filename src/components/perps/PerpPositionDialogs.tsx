"use client";

import { useTranslations } from "next-intl";
import { useMemo, useState } from "react";
import { Modal } from "@/components/kit/Modal";
import { Slider } from "@/components/kit/Slider";
import { MarkLoader } from "@/components/MarkLoader";
import { ExitFields, useExits } from "@/components/perps/ExitFields";
import { fmtSize } from "@/components/perps/PerpOrderDialog";
import { useMoney } from "@/components/SettingsProvider";
import { netPnl, TAKER_FEE, type PositionView } from "@/lib/perps/paper.ts";
import type { PerpAction } from "@/lib/perps/signed.ts";
import { fmtPrice } from "@/lib/tokens/format.ts";
import { cn } from "@/lib/utils";

const chip = (on: boolean) => cn("h-8 border px-3 text-xs font-bold transition-colors", on ? "border-primary bg-primary/10 text-primary" : "border-border text-muted-foreground hover:border-primary/50 hover:text-foreground");
const cancel = "inline-flex h-11 items-center px-3 text-sm font-bold underline underline-offset-4 hover:text-primary";
const solid = "cut-btn cut-btn-solid inline-flex h-11 items-center gap-2 px-6 text-sm font-bold disabled:opacity-50";

/** Closing all or part of a position at the market's price, with what it would come to. */
export function PerpCloseDialog({ position: p, onClose, act, startShare = 1 }: { position: PositionView; onClose: () => void; act: (a: PerpAction) => Promise<string | null>; /** The share to start with (one a CoTrader suggested). */ startShare?: number }) {
  const t = useTranslations("perps");
  const c = useTranslations("common");
  const fmt = useMoney();
  const [share, setShare] = useState(startShare);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const closeFee = p.markPx === null ? null : share * p.size * p.markPx * (p.closeFeeRate ?? TAKER_FEE);
  const whole = netPnl(p);
  const result = whole === null ? null : whole * share;
  const submit = async () => {
    setBusy(true);
    setError(null);
    const err = await act({ action: "close", id: p.id, fraction: share });
    setBusy(false);
    if (err) setError(err);
    else onClose();
  };
  return (
    <Modal open onClose={() => !busy && onClose()} title={t(p.side === "long" ? "closeLong" : "closeShort", { symbol: p.symbol })} className="sm:max-w-md">
      <div className="flex flex-col gap-5">
        <div className="flex flex-col gap-2">
          <span className="flex items-baseline justify-between gap-3 text-sm font-bold">
            {c("amount")}
            <span className="font-heading text-base tabular-nums">{Math.round(share * 100)}%</span>
          </span>
          <Slider label={t("shareToClose")} min={1} max={100} step={1} value={Math.round(share * 100)} onChange={(p) => setShare(p / 100)} />
          <div className="flex flex-wrap gap-2">
            {[0.25, 0.5, 0.75, 1].map((s) => (
              <button key={s} type="button" aria-pressed={share === s} onClick={() => setShare(s)} className={chip(share === s)}>
                {s === 1 ? c("all") : `${s * 100}%`}
              </button>
            ))}
          </div>
        </div>
        <dl className="flex flex-col gap-1.5 border border-border bg-background/40 p-3 text-sm">
          <div className="flex items-center justify-between gap-3"><dt className="text-muted-foreground">{t("size")}</dt><dd className="font-bold tabular-nums">{fmtSize(p.size * share)} {p.symbol}</dd></div>
          <div className="flex items-center justify-between gap-3"><dt className="text-muted-foreground">{t("estPrice")}</dt><dd className="tabular-nums">{fmtPrice(p.markPx)}</dd></div>
          <div className="flex items-center justify-between gap-3"><dt className="text-muted-foreground">{t("fee")}</dt><dd className="tabular-nums">{closeFee === null ? t("na") : fmt(closeFee, "USD")}</dd></div>
          <div className="flex items-center justify-between gap-3">
            <dt className="text-muted-foreground">{t("estPnl")}</dt>
            <dd className={cn("font-bold tabular-nums", result !== null && (result >= 0 ? "text-primary" : "text-destructive"))}>{result === null ? t("na") : `${result >= 0 ? "+" : ""}${fmt(result, "USD")}`}</dd>
          </div>
        </dl>
        <p className="-mt-2 text-xs text-muted-foreground">{t("inclFees")}</p>
        {error && <p role="alert" className="border border-destructive/50 bg-destructive/10 px-3 py-2 text-sm font-bold">{error}</p>}
        <div className="flex flex-wrap items-center justify-end gap-3 pt-1">
          <button type="button" onClick={onClose} disabled={busy} className={cancel}>{c("cancel")}</button>
          <button type="button" onClick={() => void submit()} disabled={busy} className={solid}>
            {busy && <MarkLoader className="size-4" />} {share === 1 ? t("closePosition") : t("closePct", { pct: Math.round(share * 100) })}
          </button>
        </div>
      </div>
    </Modal>
  );
}

/** Changing or removing a position's stop and take-profit, typed the same ways as in the order dialog. */
export function PerpExitsDialog({ position: p, onClose, act }: { position: PositionView; onClose: () => void; act: (a: PerpAction) => Promise<string | null> }) {
  const t = useTranslations("perps");
  const c = useTranslations("common");
  const basis = useMemo(() => ({ entryPx: p.entryPx, side: p.side, leverage: p.leverage, size: p.size, liqPx: p.liquidationPx }), [p.entryPx, p.side, p.leverage, p.size, p.liquidationPx]);
  const exits = useExits(basis, { stopPx: p.stopPx, takePx: p.trims[0]?.px ?? null, share: p.trims[0]?.fraction ?? 1 });
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const submit = async () => {
    setBusy(true);
    setError(null);
    const err = await act({ action: "exits", id: p.id, stopPx: exits.stopPx, trims: exits.takePx ? [{ px: exits.takePx, fraction: exits.share }] : [] });
    setBusy(false);
    if (err) setError(err);
    else onClose();
  };

  return (
    <Modal open onClose={() => !busy && onClose()} title={t(p.side === "long" ? "exitsLong" : "exitsShort", { symbol: p.symbol })} className="sm:max-w-md">
      <div className="flex flex-col gap-5">
        <p className="text-sm text-muted-foreground">Entry {fmtPrice(p.entryPx)} at {p.leverage}x. Leave a field empty to remove it.</p>
        <ExitFields {...exits.fields} empty={t("noneField")} />
        {error && <p role="alert" className="border border-destructive/50 bg-destructive/10 px-3 py-2 text-sm font-bold">{error}</p>}
        <div className="flex flex-wrap items-center justify-end gap-3 pt-1">
          <button type="button" onClick={onClose} disabled={busy} className={cancel}>{c("cancel")}</button>
          <button type="button" onClick={() => void submit()} disabled={busy || exits.bad} className={solid}>
            {busy && <MarkLoader className="size-4" />} Save
          </button>
        </div>
      </div>
    </Modal>
  );
}
