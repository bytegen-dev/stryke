"use client";

import { Info } from "lucide-react";
import { useTranslations } from "next-intl";
import { useMemo, useState } from "react";
import { Modal } from "@/components/kit/Modal";
import { Slider } from "@/components/kit/Slider";
import { MarkLoader } from "@/components/MarkLoader";
import { ExitFields, UnitInput, useExits } from "@/components/perps/ExitFields";
import { MarketPicker } from "@/components/perps/MarketPicker";
import { useMoney } from "@/components/SettingsProvider";
import { fillPrice, type PerpMarket } from "@/lib/perps/markets.ts";
import { liquidationPx, maintenanceRateFor, MIN_NOTIONAL, TAKER_FEE, type PositionView, type Side } from "@/lib/perps/paper.ts";
import type { PerpAction } from "@/lib/perps/signed.ts";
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

export { UnitInput } from "@/components/perps/ExitFields";

/** An order filled in to start from: the side, the paper USDC put in, the leverage, and a stop and take profit as prices. */
export interface OrderStart {
  side: Side;
  margin: number;
  leverage: number;
  stopPx?: number | null;
  takePx?: number | null;
}

/**
 * Opening a paper perps position: the market, long or short, how much paper USDC to put in and with what leverage, and, if wanted, a stop and a take-profit, each typed
 * as a price, a percent of the money put in (at 4x, a 10% loss is a 2.5% move) or dollars. The figures are worked out here
 * from the market's price for a preview; the order itself is priced and checked on the server. On a market already held, it adds to that position instead: the same side and
 * leverage, no stop or take-profit of its own (the position keeps its), and a preview of what the position becomes.
 */
export function PerpOrderDialog({ open, onClose, markets, balance, act, initial, positions = [], start, chartHref }: { open: boolean; onClose: () => void; markets: PerpMarket[]; balance: number; act: (a: PerpAction) => Promise<string | null>; /** A market to start with. */ initial?: PerpMarket | null; /** Open positions: an order on one of their markets adds to it. */ positions?: PositionView[]; /** An order to start from, filled in (one a CoTrader suggested). */ start?: OrderStart; /** The page that charts a market (the demo's), for a View asset link; none for live perps, which have no page of their own. */ chartHref?: (market: string) => string }) {
  const t = useTranslations("perps");
  const c = useTranslations("common");
  const fmt = useMoney();
  const [market, setMarket] = useState<PerpMarket | null>(initial ?? null);
  const [picked, setSide] = useState<Side>(start?.side ?? "long");
  const [typed, setTyped] = useState(start ? String(start.margin) : "");
  /** A share of the balance chosen with the 10% to Max buttons: the amount then follows the leverage, so the fee always fits. Null once an amount is typed. */
  const [share, setShare] = useState<number | null>(null);
  const [leverage, setLeverage] = useState(() => Math.min(start?.leverage ?? 5, initial?.maxLeverage ?? 5));
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  // The market chosen, at its latest price.
  const m = market ? (markets.find((x) => x.name === market.name) ?? market) : null;
  // A position already open on this market: the order adds to it, on its side and at its leverage.
  const held = m ? (positions.find((p) => p.market === m.name) ?? null) : null;
  const side = held?.side ?? picked;
  const lev = held ? held.leverage : m ? Math.min(leverage, m.maxLeverage) : leverage;
  /** The most that can go in as margin, leaving room for the fee at this leverage. */
  const feeRate = m?.takerFee ?? TAKER_FEE;
  const maxMargin = (part: number) => roundDown((balance * part) / (1 + lev * feeRate), 2);
  const margin = share === null ? typed : String(maxMargin(share));

  const plan = useMemo(() => {
    if (!m) return null;
    const put = num(margin);
    if (put === null || Number.isNaN(put) || put <= 0) return null;
    const px = fillPrice(m, side === "long" ? "buy" : "sell");
    const size = roundDown((put * lev) / px, m.szDecimals);
    const notional = size * px;
    const used = notional / lev;
    const fee = notional * feeRate;
    // Added to a held position, the preview is the whole position afterwards: the entry the average by size.
    const total = held ? held.size + size : size;
    const entry = held && total > 0 ? (held.size * held.entryPx + size * px) / total : px;
    const backing = (held?.margin ?? 0) + used;
    const liq = size > 0 ? liquidationPx({ side, size: total, entryPx: entry, margin: backing, maintenanceRate: held?.maintenanceRate ?? maintenanceRateFor(m.maxLeverage) }) : null;
    const stopPast = Boolean(held?.stopPx != null && liq !== null && (side === "long" ? held.stopPx! <= liq || held.stopPx! >= entry : held.stopPx! >= liq || held.stopPx! <= entry));
    const takePast = Boolean(held?.trims.some((t) => (side === "long" ? t.px <= entry : t.px >= entry)));
    return { px, size, notional, used, fee, liq, total, entry, exitsPast: stopPast || takePast, tooSmall: notional < MIN_NOTIONAL, tooMuch: used + fee > balance + 1e-9 };
  }, [m, margin, side, lev, balance, held, feeRate]);
  // The stop and take-profit, measured from the estimated entry: typed as a price, a percent of the amount, or dollars.
  const basis = useMemo(() => (plan ? { entryPx: plan.px, side, leverage: lev, size: plan.size, liqPx: plan.liq } : null), [plan, side, lev]);
  const exits = useExits(basis, start && (start.stopPx || start.takePx) ? { stopPx: start.stopPx ?? null, takePx: start.takePx ?? null, share: 1 } : undefined);

  const ok = Boolean(m && plan && !plan.tooSmall && !plan.tooMuch && !(held ? plan.exitsPast : exits.bad) && !busy);

  const submit = async () => {
    if (!m || !plan) return;
    setBusy(true);
    setError(null);
    const err = await act({
      action: "open",
      market: m.name,
      side,
      margin: num(margin) ?? 0,
      leverage: lev,
      // Adding keeps the position's own stop and take-profit.
      stopPx: held ? null : exits.stopPx,
      trims: held ? null : exits.takePx ? [{ px: exits.takePx, fraction: exits.share }] : null,
    });
    setBusy(false);
    if (err) setError(err);
    else onClose();
  };

  return (
    <Modal open={open} onClose={() => !busy && onClose()} title={held && m ? t(held.side === "long" ? "addTitleLong" : "addTitleShort", { symbol: m.symbol }) : m ? t("tradeTitle", { symbol: m.symbol }) : t("openPosition")} className="sm:max-w-lg" chartHref={m && chartHref ? chartHref(m.name) : null} chartLabel={t("viewAsset")}>
      <div className="flex flex-col gap-5">
        <div className="flex flex-col gap-2">
          <span className="text-sm font-bold">{t("market")}</span>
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

        {held ? (
          <dl className="flex flex-col gap-1.5 border border-border bg-background/40 p-3 text-sm">
            <div className="flex items-center justify-between gap-3"><dt className="text-muted-foreground">{t("youHold")}</dt><dd className="font-bold tabular-nums">{t("holdLine", { size: fmtSize(held.size), symbol: held.symbol, side: t(held.side === "long" ? "longLc" : "shortLc"), leverage: held.leverage })}</dd></div>
            <div className="flex items-center justify-between gap-3"><dt className="text-muted-foreground">{t("entry")}</dt><dd className="tabular-nums">{fmtPrice(held.entryPx)}</dd></div>
            <div className="flex items-center justify-between gap-3"><dt className="text-muted-foreground">{t("liquidation")}</dt><dd className="tabular-nums text-destructive">{held.liquidationPx === null ? t("none") : fmtPrice(held.liquidationPx)}</dd></div>
          </dl>
        ) : (
          <>
            <div className="grid grid-cols-2 gap-2" role="radiogroup" aria-label={t("longOrShort")}>
              {(["long", "short"] as const).map((s) => (
                <button
                  key={s}
                  type="button"
                  role="radio"
                  aria-checked={side === s}
                  onClick={() => setSide(s)}
                  className={cn("h-10 border text-sm font-bold transition-colors", side === s ? (s === "long" ? "border-primary bg-primary/10 text-primary" : "border-destructive bg-destructive/10 text-destructive") : "border-border text-muted-foreground hover:border-primary/50 hover:text-foreground")}
                >
                  {s === "long" ? t("long") : t("short")}
                </button>
              ))}
            </div>
            <p className="-mt-2 text-sm text-muted-foreground">{side === "long" ? "A long gains when the price goes up." : "A short gains when the price goes down."}</p>
          </>
        )}

        <div className="flex flex-col gap-2">
          <span className="flex items-baseline justify-between gap-3 text-sm font-bold">
            {c("amount")}
            <button type="button" onClick={() => setShare(1)} aria-label={t("useMost", { amount: fmt(balance, "USD") })} className="text-xs font-normal text-muted-foreground underline-offset-4 transition-colors hover:text-primary hover:underline">{t("availableBtn", { amount: fmt(balance, "USD") })}</button>
          </span>
          <UnitInput value={margin} onChange={(v) => { setShare(null); setTyped(v); }} unit="USDC" label={c("amount")} />
          <div className="flex flex-wrap gap-2">
            {[0.1, 0.25, 0.5, 1].map((s) => (
              <button key={s} type="button" aria-pressed={share === s} onClick={() => setShare(s)} className={cn(chip, share === s && "border-primary bg-primary/10 text-primary")}>
                {s === 1 ? c("max") : `${s * 100}%`}
              </button>
            ))}
          </div>
        </div>

        {!held && (
          <>
            <div className="flex flex-col gap-2">
              <span className="flex items-baseline justify-between gap-3 text-sm font-bold">
                {t("leverage")}
                <span className="font-heading text-base tabular-nums">{lev}x</span>
              </span>
              <Slider value={lev} onChange={setLeverage} min={1} max={m?.maxLeverage ?? 10} step={1} label={t("leverage")} disabled={!m} />
              {/* Common leverages below the market's highest, then Max: the market's highest. */}
              <div className="flex flex-wrap gap-2">
                {[...[2, 5, 10, 20].filter((x) => x < (m?.maxLeverage ?? 10)), m?.maxLeverage ?? 10].map((x, i, all) => (
                  <button key={x} type="button" disabled={!m} aria-pressed={lev === x} onClick={() => setLeverage(x)} className={cn(chip, lev === x && "border-primary bg-primary/10 text-primary", "disabled:pointer-events-none disabled:opacity-40")}>
                    {i === all.length - 1 ? t("maxLev", { x }) : `${x}x`}
                  </button>
                ))}
              </div>
            </div>

            <ExitFields {...exits.fields} />
            {lev > 50 && (
              <p role="note" className="-mt-2 border border-destructive/50 bg-destructive/10 px-3 py-2 text-xs leading-relaxed text-pretty">
                {t("highLev", { leverage: lev, fees: (lev * feeRate * 2 * 100).toLocaleString("en-US", { maximumFractionDigits: 0 }), move: ((1 / lev - 1 / (2 * (m?.maxLeverage ?? lev))) * 100).toLocaleString("en-US", { maximumFractionDigits: 2 }) })}
              </p>
            )}
            <p className="-mt-2 flex items-start gap-1.5 text-xs leading-relaxed text-muted-foreground"><Info className="mt-0.5 size-3.5 shrink-0" aria-hidden /> <span>{t("levNote", { leverage: lev, pct: (10 / lev).toLocaleString("en-US", { maximumFractionDigits: 2 }) })}</span></p>
          </>
        )}

        {plan?.tooSmall && <p role="alert" className="text-xs font-bold text-destructive">{t("minSize", { amount: `$${MIN_NOTIONAL}` })}</p>}
        {plan?.tooMuch && !plan.tooSmall && <p role="alert" className="text-xs font-bold text-destructive">{t("notEnough")}</p>}
        {held && plan?.exitsPast && !plan.tooSmall && !plan.tooMuch && <p role="alert" className="text-xs font-bold text-destructive">{t("exitsPast")}</p>}
        {m && plan && !plan.tooSmall && !plan.tooMuch && (
          <dl className="flex flex-col gap-1.5 border border-border bg-background/40 p-3 text-sm">
            <div className="flex items-center justify-between gap-3"><dt className="text-muted-foreground">{held ? t("adds") : t("position")}</dt><dd className="font-bold tabular-nums">{fmtSize(plan.size)} {m.symbol} · {fmt(plan.notional, "USD")}</dd></div>
            {held && <div className="flex items-center justify-between gap-3"><dt className="text-muted-foreground">{t("positionAfter")}</dt><dd className="font-bold tabular-nums">{fmtSize(plan.total)} {m.symbol}</dd></div>}
            <div className="flex items-center justify-between gap-3"><dt className="text-muted-foreground">{held ? t("estNewEntry") : t("estEntry")}</dt><dd className="tabular-nums">{fmtPrice(plan.entry)}</dd></div>
            <div className="flex items-center justify-between gap-3"><dt className="text-muted-foreground">{t("estLiq")}</dt><dd className="tabular-nums text-destructive">{plan.liq === null ? t("none") : fmtPrice(plan.liq)}</dd></div>
            <div className="flex items-center justify-between gap-3"><dt className="text-muted-foreground">{t("fee")}</dt><dd className="tabular-nums">{fmt(plan.fee, "USD")}</dd></div>
          </dl>
        )}

        {error && <p role="alert" className="border border-destructive/50 bg-destructive/10 px-3 py-2 text-sm font-bold">{error}</p>}
        <div className="flex flex-wrap items-center justify-end gap-3 pt-1">
          <button type="button" onClick={onClose} disabled={busy} className="inline-flex h-11 items-center px-3 text-sm font-bold underline underline-offset-4 hover:text-primary">{c("cancel")}</button>
          <button type="button" onClick={() => void submit()} disabled={!ok} className="cut-btn cut-btn-solid inline-flex h-11 items-center gap-2 px-6 text-sm font-bold disabled:opacity-50">
            {busy && <MarkLoader className="size-4" />} {held ? t(side === "long" ? "addToLong" : "addToShort") : side === "long" ? t("openLong") : t("openShort")}
          </button>
        </div>
      </div>
    </Modal>
  );
}
