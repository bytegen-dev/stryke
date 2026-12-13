"use client";

import { FlaskConical, Zap } from "lucide-react";
import Link from "next/link";
import { useTranslations } from "next-intl";
import { MarkLoader } from "@/components/MarkLoader";
import { Input } from "@/components/ui/input";
import { POLY_ID_BASE } from "@/lib/predict/markets.ts";
import { cn } from "@/lib/utils";

export type Side = "yes" | "no";
export const cents = (n: number) => `${(n * 100).toFixed(1)}¢`;
const QUICK = [10, 50, 100, 250];

/**
 * The way to the same question on the other side, as spot and perps do it: "Live trading" from the demo, "Demo trade" from live, at the foot of the trade card.
 * Polymarket's number for the question is in both ids. Nothing when the live market is not one Polymarket question, such as one name of a sports line.
 */
export function ModeLink({ mode, id, upDown }: { mode: "demo" | "live"; id: string; upDown?: boolean }) {
  const demo = useTranslations("demo");
  const token = useTranslations("token");
  const number = mode === "live" ? /^POLY-(\d+)(?:-[01])?$/.exec(id)?.[1] : /^\d+$/.test(id) && BigInt(id) > POLY_ID_BASE ? String(BigInt(id) - POLY_ID_BASE) : undefined;
  if (!number) return null;
  const Icon = mode === "demo" ? Zap : FlaskConical;
  return (
    <div className="flex border-t border-border px-4 py-3">
      <Link href={mode === "demo" ? `/predict/market/POLY-${number}${upDown ? "-0" : ""}` : `/demo/predict/${POLY_ID_BASE + BigInt(number)}`} className="inline-flex h-9 items-center gap-2 border border-border px-3 text-sm font-bold transition-colors hover:border-primary/50">
        <Icon className="size-4 text-primary" aria-hidden /> {mode === "demo" ? demo("liveTrading") : token("demoTrade")}
      </Link>
    </div>
  );
}

/**
 * The order form of a prediction market, demo or live: yes or no with its price, how much, quick amounts, what comes of it, and one button. What differs between the two
 * is passed in, so their layout cannot drift apart.
 */
export function TradeForm({ upDown, side, onSide, prices, amountLabel, note, amount, onAmount, unit, quick, rows, notices, action }: {
  /** A round answered Up or Down, not Yes or No. */
  upDown?: boolean;
  side: Side;
  onSide: (side: Side) => void;
  prices: { yes: number; no: number };
  amountLabel: string;
  /** Said beside the amount's label, such as the balance. */
  note?: React.ReactNode;
  amount: string;
  onAmount: (value: string) => void;
  unit: string;
  /** The quick amounts; the dollar ones when left out. */
  quick?: { label: string; value: string }[];
  rows?: React.ReactNode;
  notices?: React.ReactNode;
  action: { label: string; onClick: () => void; disabled: boolean; busy?: boolean } | { label: string; href: string };
}) {
  const t = useTranslations("predict");
  const cm = useTranslations("common");
  return (
    <>
      <div role="radiogroup" aria-label={t("sideLabel")} className="grid grid-cols-2 gap-2">
        {(["yes", "no"] as const).map((s) => (
          <button key={s} type="button" role="radio" aria-checked={side === s} onClick={() => onSide(s)} className={cn("flex h-14 flex-col items-start justify-center border px-3 text-left transition-colors", side === s ? (s === "yes" ? "border-primary bg-primary/10 text-primary" : "border-accent bg-accent/10 text-accent") : "border-border text-muted-foreground hover:border-primary/50 hover:text-foreground")}>
            <span className="text-sm font-bold">{upDown ? t(s === "yes" ? "up" : "down") : t(s)}</span>
            <span className="text-xs tabular-nums">{cents(prices[s])}</span>
          </button>
        ))}
      </div>
      <label className="flex flex-col gap-2">
        <span className="flex items-baseline justify-between gap-3 text-sm font-bold">
          {amountLabel}
          {note && <span className="text-xs font-normal text-muted-foreground">{note}</span>}
        </span>
        <div className="flex h-11">
          <Input inputMode="decimal" value={amount} onChange={(e) => onAmount(e.target.value.replace(",", ".").replace(/[^0-9.]/g, ""))} placeholder="0" aria-label={cm("amount")} className="h-full min-w-0 flex-1 rounded-none px-3 text-right text-sm tabular-nums" />
          <span className="grid min-w-16 place-items-center border border-l-0 border-input bg-background/60 px-3 text-xs font-bold text-muted-foreground">{unit}</span>
        </div>
      </label>
      <div className="flex flex-wrap gap-2">
        {(quick ?? QUICK.map((v) => ({ label: `$${v}`, value: String(v) }))).map((q) => (
          <button key={q.label} type="button" onClick={() => onAmount(q.value)} className="h-8 border border-border px-3 text-xs font-bold text-muted-foreground transition-colors hover:border-primary/60 hover:text-foreground">
            {q.label}
          </button>
        ))}
      </div>
      {notices}
      {rows && <dl className="flex flex-col gap-2 border border-border bg-background/40 p-3 text-sm">{rows}</dl>}
      {"href" in action ? (
        <Link href={action.href} className="cut-btn cut-btn-solid inline-flex h-11 w-full items-center justify-center text-sm font-bold">{action.label}</Link>
      ) : (
        <button type="button" onClick={action.onClick} disabled={action.disabled} className="cut-btn cut-btn-solid inline-flex h-11 w-full items-center justify-center gap-2 text-sm font-bold">
          {action.busy && <MarkLoader className="size-4" />}
          {action.label}
        </button>
      )}
    </>
  );
}

export function TradeRow({ label, value, tone }: { label: React.ReactNode; value: string; tone?: "good" | "bad" }) {
  return (
    <div className="flex items-baseline justify-between gap-3">
      <dt className="text-muted-foreground">{label}</dt>
      <dd className={cn("font-bold tabular-nums", tone === "good" && "text-primary", tone === "bad" && "text-destructive")}>{value}</dd>
    </div>
  );
}
