"use client";

import { useMemo, useState } from "react";
import { Modal } from "@/components/kit/Modal";
import { MarkLoader } from "@/components/MarkLoader";
import { fmtSize, UnitInput } from "@/components/perps/PerpOrderDialog";
import { useMoney } from "@/components/SettingsProvider";
import { pxForReturn, TAKER_FEE, type PositionView } from "@/lib/perps/paper.ts";
import type { PerpAction } from "@/lib/server/paperPerps.ts";
import { fmtPrice } from "@/lib/tokens/format.ts";
import { cn } from "@/lib/utils";

const chip = (on: boolean) => cn("h-8 border px-3 text-xs font-bold transition-colors", on ? "border-primary bg-primary/10 text-primary" : "border-border text-muted-foreground hover:border-primary/50 hover:text-foreground");
const cancel = "inline-flex h-11 items-center px-3 text-sm font-bold underline underline-offset-4 hover:text-primary";
const solid = "cut-btn cut-btn-solid inline-flex h-11 items-center gap-2 px-6 text-sm font-bold disabled:opacity-50";
const num = (s: string): number | null => {
  const t = s.trim().replace(",", ".");
  if (!t) return null;
  const n = Number(t);
  return Number.isFinite(n) ? n : NaN;
};
/** A price as a percent of the money put in, the way the order dialog writes stops and take-profits. */
const pctOf = (p: PositionView, px: number) => Math.round((Math.abs(px - p.entryPx) / p.entryPx) * p.leverage * 100 * 10) / 10;
const label = (p: PositionView) => `${p.symbol} ${p.side === "long" ? "long" : "short"}`;

/** Closing all or part of a position at the market's price, with what it would come to. */
export function PerpCloseDialog({ position: p, onClose, act }: { position: PositionView; onClose: () => void; act: (a: PerpAction) => Promise<string | null> }) {
  const fmt = useMoney();
  const [share, setShare] = useState(1);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const result = p.unrealizedPnl === null || p.markPx === null ? null : share * p.unrealizedPnl - share * p.size * p.markPx * TAKER_FEE;
  const submit = async () => {
    setBusy(true);
    setError(null);
    const err = await act({ action: "close", id: p.id, fraction: share });
    setBusy(false);
    if (err) setError(err);
    else onClose();
  };
  return (
    <Modal open onClose={() => !busy && onClose()} title={`Close ${label(p)}`} className="sm:max-w-md">
      <div className="flex flex-col gap-5">
        <div className="flex flex-col gap-2">
          <span className="text-sm font-bold">How much to close</span>
          <div className="flex flex-wrap gap-2">
            {[0.25, 0.5, 0.75, 1].map((s) => (
              <button key={s} type="button" aria-pressed={share === s} onClick={() => setShare(s)} className={chip(share === s)}>
                {s === 1 ? "All" : `${s * 100}%`}
              </button>
            ))}
          </div>
        </div>
        <dl className="flex flex-col gap-1.5 border border-border bg-background/40 p-3 text-sm">
          <div className="flex items-center justify-between gap-3"><dt className="text-muted-foreground">Closing</dt><dd className="font-bold tabular-nums">{fmtSize(p.size * share)} {p.symbol}</dd></div>
          <div className="flex items-center justify-between gap-3"><dt className="text-muted-foreground">Price, about</dt><dd className="tabular-nums">{fmtPrice(p.markPx)}</dd></div>
          <div className="flex items-center justify-between gap-3">
            <dt className="text-muted-foreground">Result, about</dt>
            <dd className={cn("font-bold tabular-nums", result !== null && (result >= 0 ? "text-primary" : "text-destructive"))}>{result === null ? "n/a" : `${result >= 0 ? "+" : ""}${fmt(result, "USD")}`}</dd>
          </div>
        </dl>
        <p className="-mt-2 text-xs text-muted-foreground">After the closing fee. Funding paid so far is already in it.</p>
        {error && <p role="alert" className="border border-destructive/50 bg-destructive/10 px-3 py-2 text-sm font-bold">{error}</p>}
        <div className="flex flex-wrap items-center justify-end gap-3 pt-1">
          <button type="button" onClick={onClose} disabled={busy} className={cancel}>Cancel</button>
          <button type="button" onClick={() => void submit()} disabled={busy} className={solid}>
            {busy && <MarkLoader className="size-4" />} {share === 1 ? "Close position" : `Close ${share * 100}%`}
          </button>
        </div>
      </div>
    </Modal>
  );
}

/** Changing or removing a position's stop and take-profit, written as a percent of the money put in, like the order dialog. */
export function PerpExitsDialog({ position: p, onClose, act }: { position: PositionView; onClose: () => void; act: (a: PerpAction) => Promise<string | null> }) {
  const [stopPct, setStopPct] = useState(p.stopPx === null ? "" : String(pctOf(p, p.stopPx)));
  const [takePct, setTakePct] = useState(p.trims[0] ? String(pctOf(p, p.trims[0].px)) : "");
  const [takeShare, setTakeShare] = useState(p.trims[0] ? String(Math.round(p.trims[0].fraction * 100)) : "100");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const plan = useMemo(() => {
    const maxStop = p.liquidationPx === null ? 100 : (Math.abs(p.entryPx - p.liquidationPx) / p.entryPx) * p.leverage * 100;
    const stop = num(stopPct);
    const take = num(takePct);
    const share = num(takeShare);
    return {
      maxStop,
      stopPx: stop && stop > 0 ? pxForReturn(p.entryPx, p.side, p.leverage, -stop) : null,
      takePx: take && take > 0 ? pxForReturn(p.entryPx, p.side, p.leverage, take) : null,
      share: share ?? 100,
      badStop: Number.isNaN(stop) || (stop !== null && (stop <= 0 || stop >= maxStop)),
      badTake: Number.isNaN(take) || (take !== null && take <= 0) || (take !== null && (share === null || Number.isNaN(share) || share <= 0 || share > 100)),
    };
  }, [p, stopPct, takePct, takeShare]);

  const submit = async () => {
    setBusy(true);
    setError(null);
    const err = await act({ action: "exits", id: p.id, stopPx: plan.stopPx, trims: plan.takePx ? [{ px: plan.takePx, fraction: plan.share / 100 }] : [] });
    setBusy(false);
    if (err) setError(err);
    else onClose();
  };

  return (
    <Modal open onClose={() => !busy && onClose()} title={`Stop and take-profit for ${label(p)}`} className="sm:max-w-md">
      <div className="flex flex-col gap-5">
        <p className="text-sm text-muted-foreground">Entered at {fmtPrice(p.entryPx)} with {p.leverage}x. Percentages are of the money you put in. Leave a field empty to remove it.</p>
        <label className="flex flex-col gap-2">
          <span className="text-sm font-bold">Stop at a loss of</span>
          <UnitInput value={stopPct} onChange={setStopPct} unit="%" label="Stop at a loss of, percent" placeholder="None" />
          <span className={cn("text-xs", plan.badStop ? "font-bold text-destructive" : "text-muted-foreground")}>
            {plan.badStop ? `Under ${Math.floor(plan.maxStop)}%, or it is liquidated first.` : plan.stopPx ? `Stops at ${fmtPrice(plan.stopPx)}` : "No stop"}
          </span>
        </label>
        <div className="flex flex-col gap-2">
          <span className="text-sm font-bold">Take profit at a gain of</span>
          <UnitInput value={takePct} onChange={setTakePct} unit="%" label="Take profit at a gain of, percent" placeholder="None" />
          {takePct.trim() !== "" && (
            <div className="flex items-center gap-2 text-xs text-muted-foreground">
              Sell
              <div className="w-28">
                <UnitInput small value={takeShare} onChange={setTakeShare} unit="%" label="Share to sell at the take-profit" />
              </div>
              of what it opened with
            </div>
          )}
          <span className={cn("text-xs", plan.badTake ? "font-bold text-destructive" : "text-muted-foreground")}>
            {plan.badTake ? "Enter a gain above 0%, and a share to sell from 1% to 100%." : plan.takePx ? `Takes profit at ${fmtPrice(plan.takePx)}` : "No take-profit"}
          </span>
        </div>
        {error && <p role="alert" className="border border-destructive/50 bg-destructive/10 px-3 py-2 text-sm font-bold">{error}</p>}
        <div className="flex flex-wrap items-center justify-end gap-3 pt-1">
          <button type="button" onClick={onClose} disabled={busy} className={cancel}>Cancel</button>
          <button type="button" onClick={() => void submit()} disabled={busy || plan.badStop || plan.badTake} className={solid}>
            {busy && <MarkLoader className="size-4" />} Save
          </button>
        </div>
      </div>
    </Modal>
  );
}
