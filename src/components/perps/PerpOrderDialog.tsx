"use client";

import { Info } from "lucide-react";
import { useMemo, useState } from "react";
import { Modal } from "@/components/kit/Modal";
import { Slider } from "@/components/kit/Slider";
import { MarkLoader } from "@/components/MarkLoader";
import { MarketPicker } from "@/components/perps/MarketPicker";
import { useMoney } from "@/components/SettingsProvider";
import { Input } from "@/components/ui/input";
import { fillPrice, type PerpMarket } from "@/lib/perps/markets.ts";
import { liquidationPx, maintenanceRateFor, MIN_NOTIONAL, pxForReturn, TAKER_FEE, type Side } from "@/lib/perps/paper.ts";
import type { PerpAction } from "@/lib/server/paperPerps.ts";
import { fmtPrice } from "@/lib/tokens/format.ts";
import { cn } from "@/lib/utils";

const chip = "h-8 border border-border px-3 text-xs font-bold text-muted-foreground transition-colors hover:border-primary/50 hover:text-foreground";
const num = (s: string): number | null => {
  const t = s.trim().replace(",", ".");
  if (!t) return null;
  const n = Number(t);
  return Number.isFinite(n) ? n : NaN;
};
const roundDown = (n: number, decimals: number) => Math.floor(n * 10 ** decimals + 1e-9) / 10 ** decimals;
/** A size without trailing zeros: 2.9, 0.015. */
export const fmtSize = (n: number) => n.toLocaleString("en-US", { maximumFractionDigits: 6 });

/** A number with its unit after it, joined into one box: the field, then the unit. */
export function UnitInput({ value, onChange, unit, label, placeholder = "0", small = false }: { value: string; onChange: (v: string) => void; unit: string; label: string; placeholder?: string; /** A short field inside a sentence: a narrower unit box, so the number has the room. */ small?: boolean }) {
  return (
    <div className="flex h-11">
      <Input inputMode="decimal" value={value} onChange={(e) => onChange(e.target.value)} placeholder={placeholder} aria-label={label} className="h-full min-w-0 flex-1 rounded-none px-3 text-right text-sm tabular-nums" />
      <span className={cn("grid place-items-center border border-l-0 border-input bg-background/60 text-xs font-bold text-muted-foreground", small ? "min-w-9 px-2" : "min-w-16 px-3")}>{unit}</span>
    </div>
  );
}

/**
 * Opening a paper perps position: the market, long or short, how much paper USDC to put in and with what leverage, and, if wanted, a stop and a take-profit. The stop and
 * the take-profit are written as a percent of the money put in (at 4x, a 10% loss is a 2.5% move), and shown as the price each one is at. The figures are worked out here
 * from the market's price for a preview; the order itself is priced and checked on the server.
 */
export function PerpOrderDialog({ open, onClose, markets, balance, act, initial }: { open: boolean; onClose: () => void; markets: PerpMarket[]; balance: number; act: (a: PerpAction) => Promise<string | null>; /** A market to start with. */ initial?: PerpMarket | null }) {
  const fmt = useMoney();
  const [market, setMarket] = useState<PerpMarket | null>(initial ?? null);
  const [side, setSide] = useState<Side>("long");
  const [typed, setTyped] = useState("");
  /** A share of the balance chosen with the 10% to Max buttons: the amount then follows the leverage, so the fee always fits. Null once an amount is typed. */
  const [share, setShare] = useState<number | null>(null);
  const [leverage, setLeverage] = useState(() => Math.min(5, initial?.maxLeverage ?? 5));
  const [stopPct, setStopPct] = useState("");
  const [takePct, setTakePct] = useState("");
  const [takeShare, setTakeShare] = useState("100");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  // The market chosen, at its latest price.
  const m = market ? (markets.find((x) => x.name === market.name) ?? market) : null;
  const lev = m ? Math.min(leverage, m.maxLeverage) : leverage;
  /** The most that can go in as margin, leaving room for the fee at this leverage. */
  const maxMargin = (part: number) => roundDown((balance * part) / (1 + lev * TAKER_FEE), 2);
  const margin = share === null ? typed : String(maxMargin(share));

  const plan = useMemo(() => {
    if (!m) return null;
    const put = num(margin);
    if (put === null || Number.isNaN(put) || put <= 0) return null;
    const px = fillPrice(m, side === "long" ? "buy" : "sell");
    const size = roundDown((put * lev) / px, m.szDecimals);
    const notional = size * px;
    const used = notional / lev;
    const fee = notional * TAKER_FEE;
    const liq = size > 0 ? liquidationPx({ side, size, entryPx: px, margin: used, maintenanceRate: maintenanceRateFor(m.maxLeverage) }) : null;
    // The most a stop can be, in percent of the money put in: where liquidation would come first.
    const maxStop = liq === null ? 100 : (Math.abs(px - liq) / px) * lev * 100;
    const stop = num(stopPct);
    const stopPx = stop && stop > 0 ? pxForReturn(px, side, lev, -stop) : null;
    const take = num(takePct);
    const takePx = take && take > 0 ? pxForReturn(px, side, lev, take) : null;
    const share = num(takeShare);
    return {
      px,
      size,
      notional,
      used,
      fee,
      liq,
      maxStop,
      stopPx,
      takePx,
      tooSmall: notional < MIN_NOTIONAL,
      tooMuch: used + fee > balance + 1e-9,
      badStop: Number.isNaN(stop) || (stop !== null && (stop <= 0 || stop >= maxStop)),
      badTake: Number.isNaN(take) || (take !== null && take <= 0) || (take !== null && (share === null || Number.isNaN(share) || share <= 0 || share > 100)) || (takePx !== null && takePx <= 0),
    };
  }, [m, margin, side, lev, stopPct, takePct, takeShare, balance]);

  const ok = Boolean(m && plan && !plan.tooSmall && !plan.tooMuch && !plan.badStop && !plan.badTake && !busy);

  const submit = async () => {
    if (!m || !plan) return;
    setBusy(true);
    setError(null);
    const share = (num(takeShare) ?? 100) / 100;
    const err = await act({
      action: "open",
      market: m.name,
      side,
      margin: num(margin) ?? 0,
      leverage: lev,
      stopPx: plan.stopPx,
      trims: plan.takePx ? [{ px: plan.takePx, fraction: share }] : null,
    });
    setBusy(false);
    if (err) setError(err);
    else onClose();
  };

  return (
    <Modal open={open} onClose={() => !busy && onClose()} title={m ? `Trade ${m.symbol}` : "Open a position"} className="sm:max-w-lg">
      <div className="flex flex-col gap-5">
        <div className="flex flex-col gap-2">
          <span className="text-sm font-bold">Market</span>
          <MarketPicker
            markets={markets}
            value={m}
            onChange={(next) => {
              setMarket(next);
              setLeverage((l) => Math.min(l, next.maxLeverage));
              setError(null);
            }}
          />
        </div>

        <div className="grid grid-cols-2 gap-2" role="radiogroup" aria-label="Long or short">
          {(["long", "short"] as const).map((s) => (
            <button
              key={s}
              type="button"
              role="radio"
              aria-checked={side === s}
              onClick={() => setSide(s)}
              className={cn("h-10 border text-sm font-bold transition-colors", side === s ? (s === "long" ? "border-primary bg-primary/10 text-primary" : "border-destructive bg-destructive/10 text-destructive") : "border-border text-muted-foreground hover:border-primary/50 hover:text-foreground")}
            >
              {s === "long" ? "Long" : "Short"}
            </button>
          ))}
        </div>
        <p className="-mt-2 text-sm text-muted-foreground">{side === "long" ? "A long gains when the price goes up." : "A short gains when the price goes down."}</p>

        <div className="flex flex-col gap-2">
          <span className="flex items-baseline justify-between gap-3 text-sm font-bold">
            Amount
            <button type="button" onClick={() => setShare(1)} aria-label={`Use the most you can, ${fmt(balance, "USD")} available`} className="text-xs font-normal text-muted-foreground underline-offset-4 transition-colors hover:text-primary hover:underline">Available {fmt(balance, "USD")}</button>
          </span>
          <UnitInput value={margin} onChange={(v) => { setShare(null); setTyped(v); }} unit="USDC" label="Amount" />
          <div className="flex flex-wrap gap-2">
            {[0.1, 0.25, 0.5, 1].map((s) => (
              <button key={s} type="button" aria-pressed={share === s} onClick={() => setShare(s)} className={cn(chip, share === s && "border-primary bg-primary/10 text-primary")}>
                {s === 1 ? "Max" : `${s * 100}%`}
              </button>
            ))}
          </div>
        </div>

        <div className="flex flex-col gap-2">
          <span className="flex items-baseline justify-between gap-3 text-sm font-bold">
            Leverage
            <span className="font-heading text-base tabular-nums">{lev}x</span>
          </span>
          <Slider value={lev} onChange={setLeverage} min={1} max={m?.maxLeverage ?? 10} step={1} label="Leverage" disabled={!m} />
          {/* Common leverages below the market's highest, then Max: the market's highest. */}
          <div className="flex flex-wrap gap-2">
            {[...[2, 5, 10, 20].filter((x) => x < (m?.maxLeverage ?? 10)), m?.maxLeverage ?? 10].map((x, i, all) => (
              <button key={x} type="button" disabled={!m} aria-pressed={lev === x} onClick={() => setLeverage(x)} className={cn(chip, lev === x && "border-primary bg-primary/10 text-primary", "disabled:pointer-events-none disabled:opacity-40")}>
                {i === all.length - 1 ? `Max ${x}x` : `${x}x`}
              </button>
            ))}
          </div>
        </div>

        <div className="grid gap-4 sm:grid-cols-2">
          <label className="flex flex-col gap-2">
            <span className="text-sm font-bold">Stop loss</span>
            <UnitInput value={stopPct} onChange={setStopPct} unit="%" label="Stop loss, percent" placeholder="None" />
            <span className={cn("text-xs", plan?.badStop ? "font-bold text-destructive" : "text-muted-foreground")}>
              {plan?.badStop ? `Keep it under ${Math.floor(plan.maxStop)}%, or liquidation comes first.` : plan?.stopPx ? `Stops at ${fmtPrice(plan.stopPx)}` : "Optional"}
            </span>
          </label>
          <div className="flex flex-col gap-2">
            <span className="text-sm font-bold">Take profit</span>
            <UnitInput value={takePct} onChange={setTakePct} unit="%" label="Take profit, percent" placeholder="None" />
            {takePct.trim() !== "" && (
              <div className="flex items-center gap-2 text-xs text-muted-foreground">
                Sell
                <div className="w-28">
                  <UnitInput small value={takeShare} onChange={setTakeShare} unit="%" label="Share to sell at the take-profit" />
                </div>
              </div>
            )}
            <span className={cn("text-xs", plan?.badTake ? "font-bold text-destructive" : "text-muted-foreground")}>
              {plan?.badTake ? "Enter a gain above 0% and a sell share from 1% to 100%." : plan?.takePx ? `Takes profit at ${fmtPrice(plan.takePx)}` : "Optional"}
            </span>
          </div>
        </div>
        <p className="-mt-2 flex items-start gap-1.5 text-xs leading-relaxed text-muted-foreground"><Info className="mt-0.5 size-3.5 shrink-0" aria-hidden /> <span>Percent of your amount: at {lev}x, a 10% loss is a {(10 / lev).toLocaleString("en-US", { maximumFractionDigits: 2 })}% price move.</span></p>

        {plan?.tooSmall && <p role="alert" className="text-xs font-bold text-destructive">Minimum position size is ${MIN_NOTIONAL}.</p>}
        {plan?.tooMuch && !plan.tooSmall && <p role="alert" className="text-xs font-bold text-destructive">Not enough balance, including the fee.</p>}
        {m && plan && !plan.tooSmall && !plan.tooMuch && (
          <dl className="flex flex-col gap-1.5 border border-border bg-background/40 p-3 text-sm">
            <div className="flex items-center justify-between gap-3"><dt className="text-muted-foreground">Position</dt><dd className="font-bold tabular-nums">{fmtSize(plan.size)} {m.symbol} · {fmt(plan.notional, "USD")}</dd></div>
            <div className="flex items-center justify-between gap-3"><dt className="text-muted-foreground">Est. entry</dt><dd className="tabular-nums">{fmtPrice(plan.px)}</dd></div>
            <div className="flex items-center justify-between gap-3"><dt className="text-muted-foreground">Est. liquidation</dt><dd className="tabular-nums text-destructive">{plan.liq === null ? "None" : fmtPrice(plan.liq)}</dd></div>
            <div className="flex items-center justify-between gap-3"><dt className="text-muted-foreground">Fee</dt><dd className="tabular-nums">{fmt(plan.fee, "USD")}</dd></div>
          </dl>
        )}

        {error && <p role="alert" className="border border-destructive/50 bg-destructive/10 px-3 py-2 text-sm font-bold">{error}</p>}
        <div className="flex flex-wrap items-center justify-end gap-3 pt-1">
          <button type="button" onClick={onClose} disabled={busy} className="inline-flex h-11 items-center px-3 text-sm font-bold underline underline-offset-4 hover:text-primary">Cancel</button>
          <button type="button" onClick={() => void submit()} disabled={!ok} className="cut-btn cut-btn-solid inline-flex h-11 items-center gap-2 px-6 text-sm font-bold disabled:opacity-50">
            {busy && <MarkLoader className="size-4" />} {side === "long" ? "Open long" : "Open short"}
          </button>
        </div>
      </div>
    </Modal>
  );
}
