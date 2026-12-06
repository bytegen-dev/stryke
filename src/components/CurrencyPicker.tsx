"use client";

import { ChevronDown, Search } from "lucide-react";
import { NetworkBitcoin } from "@web3icons/react";
import { useTranslations } from "next-intl";
import { useEffect, useMemo, useRef, useState } from "react";
import { Popover, PopoverContent, PopoverTrigger } from "@/components/ui/popover";
import { ChainIcon } from "@/components/kit/ChainIcon";
import { currencyByCode, filterCurrencies, flagFor } from "@/lib/currencies.ts";
import { LIVE_CHAINS } from "@/lib/chain/chains.ts";
import { NATIVE } from "@/lib/displayMoney.ts";
import { cn } from "@/lib/utils";

/** The native option's mark: the Bitcoin icon at rest, cycling through each supported chain's icon while hovered. */
function NativeMark({ hovered }: { hovered: boolean }) {
  const [idx, setIdx] = useState(0);
  const tick = useRef<ReturnType<typeof setInterval> | null>(null);
  useEffect(() => {
    if (!hovered) {
      if (tick.current) { clearInterval(tick.current); tick.current = null; }
      return;
    }
    tick.current = setInterval(() => setIdx((i) => (i + 1) % LIVE_CHAINS.length), 650);
    return () => { if (tick.current) clearInterval(tick.current); };
  }, [hovered]);
  if (!hovered) return <NetworkBitcoin variant="branded" aria-hidden className="size-5 shrink-0" />;
  return <ChainIcon chain={LIVE_CHAINS[idx].id} className="size-5 shrink-0 transition-opacity duration-150" />;
}

/** The mark beside a currency: its flag, or — for the native "each chain's own coin" option — the cycling chain icons. */
const Flag = ({ code, hovered }: { code: string; hovered?: boolean }) => {
  const flag = flagFor(code);
  if (code === NATIVE) return <NativeMark hovered={hovered ?? false} />;
  return (
    <span aria-hidden className="w-5 shrink-0 text-center text-base leading-none">
      {flag || currencyByCode(code)?.symbol || ""}
    </span>
  );
};

function List({ value, onPick, none }: { value: string; onPick: (code: string) => void; none?: string }) {
  const t = useTranslations("currency");
  const [query, setQuery] = useState("");
  const [active, setActive] = useState(0);
  const items = useMemo(() => filterCurrencies(query), [query]);
  const at = Math.min(active, Math.max(0, items.length - 1));

  return (
    <div className="flex flex-col">
      <div className="flex items-center gap-2 border-b border-border px-3">
        <Search className="size-4 shrink-0 text-muted-foreground" aria-hidden />
        <input
          autoFocus
          value={query}
          onChange={(e) => {
            setQuery(e.target.value);
            setActive(0);
          }}
          onKeyDown={(e) => {
            if (e.key === "ArrowDown") {
              e.preventDefault();
              setActive(Math.min(at + 1, items.length - 1));
            } else if (e.key === "ArrowUp") {
              e.preventDefault();
              setActive(Math.max(at - 1, 0));
            } else if (e.key === "Enter") {
              e.preventDefault();
              if (items[at]) onPick(items[at].code);
            }
          }}
          placeholder={t("search")}
          aria-label={t("searchLabel")}
          role="combobox"
          aria-expanded
          aria-controls="currency-options"
          autoComplete="off"
          spellCheck={false}
          className="h-10 min-w-0 flex-1 bg-transparent text-sm outline-none placeholder:text-muted-foreground"
        />
      </div>
      <ul id="currency-options" role="listbox" className="max-h-64 overflow-y-auto py-1">
        {none && query.trim() === "" && (
          <li role="option" aria-selected={value === "NONE"} onClick={() => onPick("NONE")} className={cn("flex cursor-pointer items-center gap-2 px-3 py-1.5 text-sm hover:bg-secondary", value === "NONE" && "font-bold")}>
            <span className="w-5 shrink-0 text-center text-base leading-none" aria-hidden>
              &ndash;
            </span>
            <span className="truncate">{none}</span>
          </li>
        )}
        {items.length === 0 && <li className="px-3 py-3 text-sm text-muted-foreground">{t("noMatch", { query: query.trim() })}</li>}
        {items.map((c, i) => (
          <li
            key={c.code}
            role="option"
            aria-selected={c.code === value}
            ref={(el) => {
              if (el && i === at) el.scrollIntoView({ block: "nearest" });
            }}
            onMouseEnter={() => setActive(i)}
            onClick={() => onPick(c.code)}
            className={cn("flex cursor-pointer items-center gap-2 px-3 py-1.5 text-sm", i === at && "bg-secondary", c.code === value && "font-bold")}
          >
            <Flag code={c.code} hovered={i === at} />
            <span className="w-14 shrink-0 font-bold">{c.code}</span>
            <span className="truncate text-muted-foreground">{c.name}</span>
          </li>
        ))}
      </ul>
    </div>
  );
}

/** Choosing a currency: a button showing the flag, code and name, opening a searchable list. Never the browser's own dropdown. This is Replay's CurrencyPicker. */
export function CurrencyPicker({ value, onChange, ariaLabel, className, none }: { value: string; onChange: (code: string) => void; ariaLabel?: string; className?: string; /** When set, the list starts with a choice of this name that means "no currency" (the value "NONE"). */ none?: string }) {
  const t = useTranslations("currency");
  const [open, setOpen] = useState(false);
  const [triggerHovered, setTriggerHovered] = useState(false);
  const cur = currencyByCode(value);
  return (
    <Popover open={open} onOpenChange={setOpen}>
      <PopoverTrigger asChild>
        <button
          type="button"
          aria-haspopup="listbox"
          aria-expanded={open}
          aria-label={ariaLabel ?? t("label")}
          onMouseEnter={() => setTriggerHovered(true)}
          onMouseLeave={() => setTriggerHovered(false)}
          className={cn("flex h-10 w-full items-center justify-between gap-2 border border-input bg-transparent px-3 text-sm outline-none transition-colors hover:border-primary focus-visible:border-ring focus-visible:ring-3 focus-visible:ring-ring/50", className)}
        >
          <span className="flex min-w-0 items-center gap-2">
            {value === "NONE" ? (
              <span className="truncate">{none ?? t("none")}</span>
            ) : (
              <>
                <Flag code={value} hovered={triggerHovered} />
                <span className="font-bold">{value}</span>
                <span className="truncate text-muted-foreground">{cur?.name ?? ""}</span>
              </>
            )}
          </span>
          <ChevronDown className={cn("size-4 shrink-0 text-muted-foreground transition-transform duration-200", open && "rotate-180")} aria-hidden />
        </button>
      </PopoverTrigger>
      <PopoverContent align="start" className="w-[min(20rem,calc(100vw-2rem))] gap-0 rounded-none border border-border bg-popover p-0 ring-0">
        <List
          none={none}
          value={value}
          onPick={(code) => {
            onChange(code);
            setOpen(false);
          }}
        />
      </PopoverContent>
    </Popover>
  );
}
