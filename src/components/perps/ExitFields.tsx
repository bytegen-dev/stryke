"use client";

import { useTranslations } from "next-intl";
import { useMemo, useState } from "react";
import { useMoney } from "@/components/SettingsProvider";
import { Input } from "@/components/ui/input";
import type { Side } from "@/lib/perps/paper.ts";
import { fmtPrice } from "@/lib/tokens/format.ts";
import { cn } from "@/lib/utils";

/** A number with its unit after it, joined into one box: the field, then the unit. */
export function UnitInput({ value, onChange, unit, label, placeholder = "0" }: { value: string; onChange: (v: string) => void; unit: string; label: string; placeholder?: string }) {
  return (
    <div className="flex h-11">
      <Input inputMode="decimal" value={value} onChange={(e) => onChange(e.target.value)} placeholder={placeholder} aria-label={label} className="h-full min-w-0 flex-1 rounded-none px-3 text-right text-sm tabular-nums" />
      <span className="grid min-w-16 place-items-center border border-l-0 border-input bg-background/60 px-3 text-xs font-bold text-muted-foreground">{unit}</span>
    </div>
  );
}

/** How a stop or take-profit is written: the price itself, the gain or loss as a percent of the money put in, or that gain or loss in dollars. */
export type ExitMode = "price" | "pct" | "usd";
type Kind = "stop" | "take";
/** What a stop or take-profit is measured from. */
export interface ExitBasis {
  entryPx: number;
  side: Side;
  leverage: number;
  /** How much of the coin is held (or would be): turns a dollar gain into a price. */
  size: number;
  liqPx: number | null;
}

/** The three ways to write a level. `label` is what the small switch shows (a sign needs no translating; the word for a price has its own message), `name` the message that says it in full. */
const MODES: { id: ExitMode; label: string | null; name: "modeNamePrice" | "modeNamePct" | "modeNameUsd" }[] = [
  { id: "price", label: null, name: "modeNamePrice" },
  { id: "pct", label: "%", name: "modeNamePct" },
  { id: "usd", label: "$", name: "modeNameUsd" },
];
const dir = (side: Side) => (side === "long" ? 1 : -1);
const num = (s: string): number | null => {
  const t = s.trim().replace(",", ".");
  if (!t) return null;
  const n = Number(t);
  return Number.isFinite(n) ? n : NaN;
};

/** The price a typed figure means. A stop's percent and dollars are a loss, typed as a plain number. */
function priceFor(kind: Kind, mode: ExitMode, v: number, b: ExitBasis): number {
  if (mode === "price") return v;
  const gain = kind === "take" ? v : -v;
  if (mode === "pct") return b.entryPx * (1 + (dir(b.side) * gain) / 100 / b.leverage);
  return b.size > 0 ? b.entryPx + (dir(b.side) * gain) / b.size : NaN;
}

/** How a price reads in a mode: a gain for a take-profit, a loss for a stop (positive when it is one). */
function figureFor(kind: Kind, mode: ExitMode, px: number, b: ExitBasis): number {
  if (mode === "price") return px;
  const move = dir(b.side) * (px - b.entryPx);
  const g = kind === "take" ? move : -move;
  return mode === "pct" ? (g / b.entryPx) * b.leverage * 100 : g * b.size;
}

const tidy = (mode: ExitMode, n: number) => String(mode === "price" ? Number(n.toPrecision(6)) : Math.round(n * 100) / 100);

/**
 * A stop and a take-profit, each typed as a price, a percent of the money put in, or dollars, as the trader chooses; switching keeps the same level. Gives the prices
 * to send and whether either is wrong. `start` is what an open position already has.
 */
export function useExits(b: ExitBasis | null, start?: { stopPx: number | null; takePx: number | null; share: number }) {
  const [modes, setModes] = useState<Record<Kind, ExitMode>>({ stop: "pct", take: "pct" });
  const [values, setValues] = useState<Record<Kind, string>>(() => ({
    stop: start?.stopPx != null && b ? tidy("pct", figureFor("stop", "pct", start.stopPx, b)) : "",
    take: start?.takePx != null && b ? tidy("pct", figureFor("take", "pct", start.takePx, b)) : "",
  }));
  const [share, setShare] = useState(start?.share ?? 1);

  const read = useMemo(() => {
    const one = (kind: Kind) => {
      const v = num(values[kind]);
      // Nothing typed, or nothing yet to measure from (no amount in the order): no level, and nothing wrong.
      if (v === null || !b) return { px: null, bad: false };
      if (Number.isNaN(v) || v <= 0) return { px: null, bad: true };
      const px = priceFor(kind, modes[kind], v, b);
      if (!(px > 0)) return { px: null, bad: true };
      const gains = dir(b.side) * (px - b.entryPx);
      const bad = kind === "take" ? gains <= 0 : gains >= 0 || (b.liqPx !== null && dir(b.side) * (px - b.liqPx) <= 0);
      return { px: bad ? null : px, bad };
    };
    return { stop: one("stop"), take: one("take") };
  }, [values, modes, b]);

  const setMode = (kind: Kind, next: ExitMode) => {
    // Keep the same level: what was typed is written again in the new way.
    const px = read[kind].px;
    if (px !== null && b) setValues((v) => ({ ...v, [kind]: tidy(next, figureFor(kind, next, px, b)) }));
    setModes((m) => ({ ...m, [kind]: next }));
  };

  return {
    stopPx: read.stop.px,
    takePx: read.take.px,
    share,
    bad: read.stop.bad || read.take.bad,
    fields: { b, modes, values, read, share, setShare, setMode, setValue: (kind: Kind, v: string) => setValues((x) => ({ ...x, [kind]: v })) },
  };
}

const chip = (on: boolean) => cn("h-8 border px-2.5 text-xs font-bold transition-colors", on ? "border-primary bg-primary/10 text-primary" : "border-border text-muted-foreground hover:border-primary/50 hover:text-foreground");

/** The stop and take-profit fields, from `useExits(...).fields`. */
export function ExitFields({ b, modes, values, read, share, setShare, setMode, setValue, empty }: ReturnType<typeof useExits>["fields"] & { /** What an empty field says it means. */ empty?: string }) {
  const t = useTranslations("perps");
  const c = useTranslations("common");
  const fmt = useMoney();
  const signed = (kind: Kind, mode: ExitMode, px: number) => {
    if (!b) return "";
    const f = figureFor(kind, mode, px, b);
    const sign = kind === "take" ? "+" : "−";
    return mode === "price" ? fmtPrice(px) : mode === "pct" ? `${sign}${Math.abs(f).toLocaleString("en-US", { maximumFractionDigits: 2 })}%` : `${sign}${fmt(Math.abs(f), "USD")}`;
  };
  const hint = (kind: Kind) => {
    const r = read[kind];
    const mode = modes[kind];
    if (r.bad) {
      if (!b) return "";
      if (kind === "take") return mode === "price" ? t(b.side === "long" ? "enterAbove" : "enterBelow", { px: fmtPrice(b.entryPx) }) : t("gainAbove0");
      if (b.liqPx === null) return mode === "price" ? t(b.side === "long" ? "enterBelow" : "enterAbove", { px: fmtPrice(b.entryPx) }) : t("lossAbove0");
      const most = figureFor("stop", mode, b.liqPx, b);
      return mode === "price"
        ? t("keepBetween", { from: fmtPrice(b.liqPx), to: fmtPrice(b.entryPx) })
        : t("keepUnder", { most: mode === "pct" ? `${Math.floor(most)}%` : fmt(Math.floor(most), "USD") });
    }
    if (r.px === null) return empty ?? t("optional");
    const others = MODES.filter((m) => m.id !== mode && m.id !== "price").map((m) => signed(kind, m.id, r.px!));
    return mode === "price" ? others.join(" · ") : `${t(kind === "stop" ? "stopsAt" : "takesAt", { px: fmtPrice(r.px) })} · ${others.join(" · ")}`;
  };

  const field = (kind: Kind) => {
    const title = kind === "stop" ? t("stopLoss") : t("takeProfit");
    const mode = modes[kind];
    return (
      <div className="flex min-w-0 flex-col gap-2">
        <div className="flex items-center justify-between gap-2">
          <span className="text-sm font-bold">{title}</span>
          {/* Whether the level is typed as a price, a percent of the amount, or dollars. */}
          <div role="radiogroup" aria-label={kind === "stop" ? t("stopIn") : t("takeIn")} className="flex border border-border">
            {MODES.map((m) => (
              <button key={m.id} type="button" role="radio" aria-checked={mode === m.id} aria-label={t(m.name)} onClick={() => setMode(kind, m.id)} className={cn("h-7 min-w-8 px-2 text-xs font-bold transition-colors", mode === m.id ? "bg-primary text-primary-foreground" : "text-muted-foreground hover:text-foreground")}>
                {m.label ?? t("modePrice")}
              </button>
            ))}
          </div>
        </div>
        <UnitInput value={values[kind]} onChange={(v) => setValue(kind, v)} unit={mode === "pct" ? "%" : "USD"} label={t("fieldLabel", { title, mode: t(MODES.find((m) => m.id === mode)!.name) })} placeholder={t("noneField")} />
        {kind === "take" && read.take.px !== null && (
          <div className="flex items-center gap-1.5 text-xs text-muted-foreground">
            <span className="mr-1">{t("closeShare")}</span>
            {[0.25, 0.5, 0.75, 1].map((s) => (
              <button key={s} type="button" aria-pressed={share === s} onClick={() => setShare(s)} className={chip(share === s)}>
                {s === 1 ? c("all") : `${s * 100}%`}
              </button>
            ))}
          </div>
        )}
        <span className={cn("text-xs text-pretty", read[kind].bad ? "font-bold text-destructive" : "text-muted-foreground")}>{hint(kind)}</span>
      </div>
    );
  };

  return (
    // Side by side where there is room for both; one above the other on a phone.
    <div className="grid items-start gap-5 sm:grid-cols-2 sm:gap-4">
      {field("stop")}
      {field("take")}
    </div>
  );
}
