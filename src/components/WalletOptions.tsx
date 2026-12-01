"use client";

import { Activity, CalendarPlus, Coins, EyeOff, RotateCcw, Layers, TrendingDown, TrendingUp, ShieldOff, Hourglass, type LucideIcon } from "lucide-react";
import { Modal } from "@/components/kit/Modal";
import type { PublicWatch } from "@/lib/watch/public.ts";
import { DEFAULT_VIEW, filterCount, type Filter, type Sort, type View } from "@/lib/watch/view.ts";
import { cn } from "@/lib/utils";

const SORTS: { id: Sort; label: string; text: string; Icon: LucideIcon }[] = [
  { id: "value", label: "Biggest first", text: "By what each wallet is worth", Icon: Coins },
  { id: "activity", label: "Latest trade", text: "The one that traded last on top", Icon: Activity },
  { id: "added", label: "Your order", text: "The way you arranged them", Icon: CalendarPlus },
];

const FILTERS: { id: Filter; label: string; Icon: LucideIcon }[] = [
  { id: "positions", label: "Holding tokens", Icon: Layers },
  { id: "up", label: "Up today", Icon: TrendingUp },
  { id: "down", label: "Down today", Icon: TrendingDown },
  { id: "norules", label: "No rules on", Icon: ShieldOff },
  { id: "reading", label: "Still being read", Icon: Hourglass },
];

/** Sort and filter the wallets on the Watch screen. Changes apply as they are made; the list behind the dialog follows. */
export function WalletOptions({ open, onClose, view, onChange, watches }: { open: boolean; onClose: () => void; view: View; onChange: (v: View) => void; watches: PublicWatch[] }) {
  const toggleFilter = (f: Filter) => onChange({ ...view, filters: view.filters.includes(f) ? view.filters.filter((x) => x !== f) : [...view.filters, f] });
  const hiddenCount = view.hidden.filter((id) => watches.some((w) => w.id === id)).length;
  const changed = view.sort !== DEFAULT_VIEW.sort || view.filters.length > 0 || view.showHidden;

  return (
    <Modal open={open} onClose={onClose} title="Sort and filter">
      <div className="flex flex-col gap-6">
        <fieldset className="flex flex-col gap-2">
          <legend className="pb-2 text-sm font-bold">Sort by</legend>
          <div className="grid gap-2 sm:grid-cols-3" role="radiogroup" aria-label="Sort by">
            {SORTS.map(({ id, label, text, Icon }) => {
              const on = view.sort === id;
              return (
                <button key={id} type="button" role="radio" aria-checked={on} onClick={() => onChange({ ...view, sort: id })} className={cn("tex-hover flex flex-col items-start gap-1.5 border p-3 text-left transition-colors", on ? "border-primary bg-primary/10" : "border-border hover:border-primary/50")}>
                  <Icon className={cn("size-5", on ? "text-primary" : "text-muted-foreground")} aria-hidden />
                  <span className="text-sm font-bold">{label}</span>
                  <span className="text-xs leading-snug text-muted-foreground">{text}</span>
                </button>
              );
            })}
          </div>
        </fieldset>

        <fieldset className="flex flex-col gap-2">
          <legend className="pb-2 text-sm font-bold">Filters</legend>
          <div className="flex flex-wrap gap-2">
            {FILTERS.map(({ id, label, Icon }) => {
              const on = view.filters.includes(id);
              const n = filterCount(watches, id);
              return (
                <button key={id} type="button" aria-pressed={on} onClick={() => toggleFilter(id)} className={cn("inline-flex h-10 items-center gap-2 border px-3 text-sm font-bold transition-colors", on ? "border-primary bg-primary/10 text-primary" : "border-border text-muted-foreground hover:border-primary/50 hover:text-foreground")}>
                  <Icon className="size-4" aria-hidden /> {label}
                  <span className="border border-border px-1.5 text-[10px] tabular-nums text-muted-foreground">{n}</span>
                </button>
              );
            })}
            <button type="button" aria-pressed={view.showHidden} onClick={() => onChange({ ...view, showHidden: !view.showHidden })} className={cn("inline-flex h-10 items-center gap-2 border px-3 text-sm font-bold transition-colors", view.showHidden ? "border-primary bg-primary/10 text-primary" : "border-border text-muted-foreground hover:border-primary/50 hover:text-foreground")}>
              <EyeOff className="size-4" aria-hidden /> Show hidden
              <span className="border border-border px-1.5 text-[10px] tabular-nums text-muted-foreground">{hiddenCount}</span>
            </button>
          </div>
        </fieldset>

        <div className="flex items-center justify-between gap-3 pt-1">
          <button type="button" onClick={() => onChange({ ...DEFAULT_VIEW, hidden: view.hidden })} disabled={!changed} className="inline-flex h-11 items-center gap-2 text-sm font-bold underline underline-offset-4 hover:text-primary disabled:opacity-40">
            <RotateCcw className="size-4" aria-hidden /> Reset
          </button>
          <button type="button" onClick={onClose} className="cut-btn cut-btn-solid inline-flex h-11 items-center px-6 text-sm font-bold">
            Done
          </button>
        </div>
      </div>
    </Modal>
  );
}
