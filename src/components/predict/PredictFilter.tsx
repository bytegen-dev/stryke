"use client";

import { Check, ListFilter, Search } from "lucide-react";
import { useTranslations } from "next-intl";
import type { ReactNode } from "react";
import { Input } from "@/components/ui/input";
import { Popover, PopoverContent, PopoverTrigger } from "@/components/ui/popover";
import { cn } from "@/lib/utils";

/**
 * The search box of the Predict and Movers screens: a cut-corner card (top right and bottom left), like the Demo screen's search, with the filter button inside it at the right. The filter's
 * groups are `children`; `count` is how many filters are on, and `onClear` turns them all off.
 */
export function SearchFilterBar({ query, onQuery, count, onClear, children, label, placeholder }: { query: string; onQuery: (q: string) => void; count: number; onClear: () => void; children: ReactNode; /** What is searched, for a screen other than Predict. */ label?: string; placeholder?: string }) {
  const t = useTranslations("predict");
  return (
    <div className="group cut-card pulse-hover relative flex h-11 w-full items-center pl-5 pr-3 text-sm text-muted-foreground transition-colors [--cut:11px] focus-within:text-foreground hover:text-foreground sm:max-w-md">
      <label className="flex min-w-0 flex-1 items-center gap-2">
        <span className="sr-only">{label ?? t("searchLabel")}</span>
        <Search className="size-4 shrink-0 transition-colors group-hover:text-primary group-focus-within:text-primary" aria-hidden />
        <Input value={query} onChange={(e) => onQuery(e.target.value)} placeholder={placeholder ?? t("searchPlaceholder")} className="h-11 min-w-0 flex-1 rounded-none border-0 bg-transparent px-0 shadow-none focus-visible:ring-0" />
      </label>
      <Popover>
        <PopoverTrigger asChild>
          <button type="button" aria-label={t("filter")} className="relative z-10 grid size-8 shrink-0 place-items-center text-muted-foreground transition-colors hover:text-primary data-[state=open]:text-primary">
            <ListFilter className="size-4" aria-hidden />
            {count > 0 && <span className="absolute -top-0.5 -right-0.5 grid min-w-4 place-items-center bg-primary px-1 text-[10px] font-bold leading-4 tabular-nums text-primary-foreground">{count}</span>}
          </button>
        </PopoverTrigger>
        <PopoverContent align="end" className="max-h-[var(--radix-popover-content-available-height)] w-[min(18rem,calc(100vw-2rem))] gap-3 overflow-y-auto [scrollbar-width:none] rounded-none border border-border bg-popover p-3 ring-0">
          {children}
          {count > 0 && (
            <button type="button" onClick={onClear} className="inline-flex h-9 items-center self-start px-1 text-sm font-bold underline underline-offset-4 hover:text-primary">
              {t("clearFilters")}
            </button>
          )}
        </PopoverContent>
      </Popover>
    </div>
  );
}

/** One group of choices in the filter, one lit at a time. */
export function Choice<T extends string>({ label, value, onChange, options }: { label: string; value: T; onChange: (v: T) => void; options: { value: T; label: string }[] }) {
  return (
    <div role="group" aria-label={label} className="flex flex-col gap-1">
      <span className="px-1 text-xs font-bold text-muted-foreground">{label}</span>
      {options.map((o) => (
        <button key={o.value} type="button" onClick={() => onChange(o.value)} aria-pressed={value === o.value} className={cn("flex h-10 items-center justify-between px-2 text-sm font-bold transition-colors hover:bg-background/60", value === o.value ? "text-primary" : "text-foreground")}>
          {o.label}
          {value === o.value && <Check className="size-4" aria-hidden />}
        </button>
      ))}
    </div>
  );
}
