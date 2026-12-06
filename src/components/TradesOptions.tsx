"use client";

import { Activity, Coins, EyeOff, Gift, Skull, Sparkles, TrendingDown, TrendingUp, RotateCcw, type LucideIcon } from "lucide-react";
import { useTranslations } from "next-intl";
import { Modal } from "@/components/kit/Modal";
import { ChainIcon } from "@/components/kit/ChainIcon";
import { CHAINS, type ChainId } from "@/lib/chain/chains.ts";
import { DEFAULT_TRADES_VIEW, DUST_USD, deadCount, dustCount, hiddenCount, tradesFilterCount, type PositionRow, type TradesFilter, type TradesSort, type TradesView } from "@/lib/watch/tradesView.ts";
import type { Unit } from "@/lib/cotrader/rules.ts";
import { cn } from "@/lib/utils";

const SORTS: { id: TradesSort; label: string; text: string; Icon: LucideIcon }[] = [
  { id: "value", label: "sortValue", text: "sortValueText", Icon: Coins },
  { id: "gain", label: "sortGain", text: "sortGainText", Icon: TrendingUp },
  { id: "opened", label: "sortOpened", text: "sortOpenedText", Icon: Activity },
];

const FILTERS: { id: TradesFilter; label: string; Icon: LucideIcon }[] = [
  { id: "profit", label: "profit", Icon: TrendingUp },
  { id: "loss", label: "loss", Icon: TrendingDown },
  { id: "free", label: "freeTokens", Icon: Gift },
];

/** Sort and filter the rows on the Trades screen. Changes apply as they are made; the list behind the dialog follows. */
export function TradesOptions({
  open,
  onClose,
  view,
  onChange,
  chains,
  positions,
  nativeUsd,
}: {
  open: boolean;
  onClose: () => void;
  view: TradesView;
  onChange: (v: TradesView) => void;
  chains: ChainId[];
  positions: PositionRow[];
  nativeUsd: (unit: Unit) => number | null;
}) {
  const t = useTranslations("trades");
  const tw = useTranslations("walletOptions");
  const cm = useTranslations("common");
  const toggleChain = (c: ChainId) => onChange({ ...view, chains: view.chains.includes(c) ? view.chains.filter((x) => x !== c) : [...view.chains, c] });
  const toggleFilter = (f: TradesFilter) => onChange({ ...view, filters: view.filters.includes(f) ? view.filters.filter((x) => x !== f) : [...view.filters, f] });
  const changed = view.chains.length > 0 || view.filters.length > 0 || view.showDead || view.showDust || view.showHidden || view.sort !== DEFAULT_TRADES_VIEW.sort;

  return (
    <Modal open={open} onClose={onClose} title={cm("sortFilter")}>
      <div className="flex flex-col gap-6">
        <fieldset className="flex flex-col gap-2">
          <legend className="pb-2 text-sm font-bold">{tw("sortBy")}</legend>
          <div className="grid gap-2 sm:grid-cols-3" role="radiogroup" aria-label={tw("sortBy")}>
            {SORTS.map(({ id, label, text, Icon }) => {
              const on = view.sort === id;
              return (
                <button key={id} type="button" role="radio" aria-checked={on} onClick={() => onChange({ ...view, sort: id })} className={cn("tex-hover flex flex-col items-start gap-1.5 border p-3 text-left transition-colors", on ? "border-primary bg-primary/10" : "border-border hover:border-primary/50")}>
                  <Icon className={cn("size-5", on ? "text-primary" : "text-muted-foreground")} aria-hidden />
                  <span className="text-sm font-bold">{t(label)}</span>
                  <span className="text-xs leading-snug text-muted-foreground">{t(text)}</span>
                </button>
              );
            })}
          </div>
        </fieldset>

        {chains.length > 1 && (
          <fieldset className="flex flex-col gap-2">
            <legend className="pb-2 text-sm font-bold">{tw("chainLegend")}</legend>
            <div className="flex flex-wrap gap-2">
              {chains.map((c) => {
                const on = view.chains.includes(c);
                return (
                  <button key={c} type="button" aria-pressed={on} onClick={() => toggleChain(c)} className={cn("inline-flex h-10 items-center gap-2 border px-3 text-sm font-bold transition-colors", on ? "border-primary bg-primary/10 text-primary" : "border-border text-muted-foreground hover:border-primary/50 hover:text-foreground")}>
                    <ChainIcon chain={c} className="size-4" /> {CHAINS[c].label}
                  </button>
                );
              })}
            </div>
          </fieldset>
        )}

        <fieldset className="flex flex-col gap-2">
          <legend className="pb-2 text-sm font-bold">
            {tw("filters")} <span className="font-normal text-muted-foreground">{t("openOnly")}</span>
          </legend>
          <div className="flex flex-wrap gap-2">
            {FILTERS.map(({ id, label, Icon }) => {
              const on = view.filters.includes(id);
              const n = tradesFilterCount(positions, id);
              return (
                <button key={id} type="button" aria-pressed={on} onClick={() => toggleFilter(id)} className={cn("inline-flex h-10 items-center gap-2 border px-3 text-sm font-bold transition-colors", on ? "border-primary bg-primary/10 text-primary" : "border-border text-muted-foreground hover:border-primary/50 hover:text-foreground")}>
                  <Icon className="size-4" aria-hidden /> {t(label)}
                  <span className="border border-border px-1.5 text-[10px] tabular-nums text-muted-foreground">{n}</span>
                </button>
              );
            })}
            {/* Dead tokens are left out of the list unless this is on, so it widens the list where the others narrow it. */}
            <button type="button" aria-pressed={view.showDead} onClick={() => onChange({ ...view, showDead: !view.showDead })} className={cn("inline-flex h-10 items-center gap-2 border px-3 text-sm font-bold transition-colors", view.showDead ? "border-primary bg-primary/10 text-primary" : "border-border text-muted-foreground hover:border-primary/50 hover:text-foreground")}>
              <Skull className="size-4" aria-hidden /> {t("showDead")}
              <span className="border border-border px-1.5 text-[10px] tabular-nums text-muted-foreground">{deadCount(positions, view)}</span>
            </button>
            <button type="button" aria-pressed={view.showDust} onClick={() => onChange({ ...view, showDust: !view.showDust })} className={cn("inline-flex h-10 items-center gap-2 border px-3 text-sm font-bold transition-colors", view.showDust ? "border-primary bg-primary/10 text-primary" : "border-border text-muted-foreground hover:border-primary/50 hover:text-foreground")}>
              <Sparkles className="size-4" aria-hidden /> {t("showDust")}
              <span className="border border-border px-1.5 text-[10px] tabular-nums text-muted-foreground">{dustCount(positions, nativeUsd, view)}</span>
            </button>
            <button type="button" aria-pressed={view.showHidden} onClick={() => onChange({ ...view, showHidden: !view.showHidden })} className={cn("inline-flex h-10 items-center gap-2 border px-3 text-sm font-bold transition-colors", view.showHidden ? "border-primary bg-primary/10 text-primary" : "border-border text-muted-foreground hover:border-primary/50 hover:text-foreground")}>
              <EyeOff className="size-4" aria-hidden /> {tw("showHidden")}
              <span className="border border-border px-1.5 text-[10px] tabular-nums text-muted-foreground">{hiddenCount(positions, view)}</span>
            </button>
          </div>
          <p className="text-xs leading-relaxed text-muted-foreground">A dead token has no recent price: no pool holding real liquidity. Dust is a position worth under ${DUST_USD.toFixed(2)}, such as a leftover after a sell. Both are hidden by default, and so is any token you hide yourself.</p>
        </fieldset>

        <div className="flex items-center justify-between gap-3 pt-1">
          <button type="button" onClick={() => onChange({ ...DEFAULT_TRADES_VIEW })} disabled={!changed} className="inline-flex h-11 items-center gap-2 text-sm font-bold underline underline-offset-4 hover:text-primary disabled:opacity-40">
            <RotateCcw className="size-4" aria-hidden /> {tw("reset")}
          </button>
          <button type="button" onClick={onClose} className="cut-btn cut-btn-solid inline-flex h-11 items-center px-6 text-sm font-bold">
            {cm("done")}
          </button>
        </div>
      </div>
    </Modal>
  );
}
