"use client";

import { ChevronDown, Search } from "lucide-react";
import { useTranslations } from "next-intl";
import { useEffect, useMemo, useState } from "react";
import { WalletAvatar } from "@/components/kit/WalletAvatar";
import { shortMint } from "@/lib/format.ts";
import type { Trader } from "@/lib/perps/traders.ts";
import { MarketIcon } from "@/components/perps/MarketIcon";
import { Popover, PopoverContent, PopoverTrigger } from "@/components/ui/popover";
import type { PerpMarket } from "@/lib/perps/markets.ts";
import { fmtChange, fmtPrice } from "@/lib/tokens/format.ts";
import { cn } from "@/lib/utils";

/** The 24-hour change of a market, in percent, or null when there is no price from a day ago. */
export const dayChange = (m: PerpMarket): number | null => (m.prevDayPx ? ((m.markPx - m.prevDayPx) / m.prevDayPx) * 100 : null);

/** The markets whose ticker matches what was typed: those that start with it first, busiest first within each. */
export function filterMarkets(markets: PerpMarket[], query: string): PerpMarket[] {
  const q = query.trim().toUpperCase();
  if (!q) return markets;
  const starts = markets.filter((m) => m.symbol.toUpperCase().startsWith(q));
  const has = markets.filter((m) => !m.symbol.toUpperCase().startsWith(q) && m.symbol.toUpperCase().includes(q));
  return [...starts, ...has];
}

/** The searchable list of markets, on its own: inside the picker's dropdown, and in the market search window at the top of the Perps tab. */
export function MarketList({ markets, value, onPick, onPickTrader }: { markets: PerpMarket[]; value: string | null; onPick: (m: PerpMarket) => void; /** When given, the box also finds traders by name or address. */ onPickTrader?: (t: Trader) => void }) {
  const t = useTranslations("perps");
  const [query, setQuery] = useState("");
  const [active, setActive] = useState(0);
  const items = useMemo(() => filterMarkets(markets, query).slice(0, 80), [markets, query]);
  const [found, setFound] = useState<{ q: string; traders: Trader[] }>({ q: "", traders: [] });
  const q = query.trim();
  useEffect(() => {
    if (!onPickTrader || q.length < 2) return;
    let alive = true;
    const id = setTimeout(() => {
      fetch(`/api/perps/trader-search?q=${encodeURIComponent(q)}`, { cache: "no-store" })
        .then((r) => (r.ok ? r.json() : null))
        .then((j: { traders: Trader[] } | null) => alive && j && setFound({ q, traders: j.traders }))
        .catch(() => {});
    }, 250);
    return () => {
      alive = false;
      clearTimeout(id);
    };
  }, [q, onPickTrader]);
  const traders = onPickTrader && found.q === q ? found.traders : [];
  const total = items.length + traders.length;
  const at = Math.min(active, Math.max(0, total - 1));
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
              setActive(Math.min(at + 1, total - 1));
            } else if (e.key === "ArrowUp") {
              e.preventDefault();
              setActive(Math.max(at - 1, 0));
            } else if (e.key === "Enter") {
              e.preventDefault();
              if (at < items.length) onPick(items[at]);
              else if (traders[at - items.length]) onPickTrader?.(traders[at - items.length]);
            }
          }}
          placeholder={onPickTrader ? t("searchBothHint") : t("searchTicker")}
          aria-label={onPickTrader ? t("searchBoth") : t("searchMarkets")}
          role="combobox"
          aria-expanded
          aria-controls="perp-market-options"
          autoComplete="off"
          spellCheck={false}
          className="h-10 min-w-0 flex-1 bg-transparent text-sm outline-none placeholder:text-muted-foreground"
        />
      </div>
      <ul id="perp-market-options" role="listbox" className="max-h-72 overflow-y-auto py-1 [scrollbar-width:none]">
        {total === 0 && <li className="px-3 py-3 text-sm text-muted-foreground">{q === "" ? t(onPickTrader ? "searchEmpty" : "searchTicker") : onPickTrader ? t("searchNone", { query: q }) : `No market matches “${q}”.`}</li>}
        {items.map((m, i) => {
          const change = dayChange(m);
          return (
            <li
              key={m.name}
              role="option"
              aria-selected={m.name === value}
              ref={(el) => {
                if (el && i === at) el.scrollIntoView({ block: "nearest" });
              }}
              onMouseEnter={() => setActive(i)}
              onClick={() => onPick(m)}
              className={cn("grid cursor-pointer grid-cols-[1fr_auto_auto] items-center gap-3 px-3 py-2 text-sm", i === at && "bg-secondary", m.name === value && "font-bold")}
            >
              <span className="flex min-w-0 items-center gap-2">
                <MarketIcon market={m.name} symbol={m.symbol} size={20} />
                <span className="truncate font-bold">{m.symbol}</span>
                <span className="shrink-0 text-xs text-muted-foreground">{m.maxLeverage}x</span>
              </span>
              <span className="tabular-nums">{fmtPrice(m.markPx)}</span>
              <span className={cn("w-16 text-right text-xs tabular-nums", change === null ? "text-muted-foreground" : change >= 0 ? "text-primary" : "text-destructive")}>{fmtChange(change)}</span>
            </li>
          );
        })}
        {traders.length > 0 && (
          <li role="presentation" className="px-3 pb-1 pt-3 text-xs font-bold text-muted-foreground">{t("searchTradersGroup")}</li>
        )}
        {traders.map((tr, j) => {
          const i = items.length + j;
          return (
            <li
              key={tr.address}
              role="option"
              aria-selected={false}
              onMouseEnter={() => setActive(i)}
              onClick={() => onPickTrader?.(tr)}
              className={cn("flex cursor-pointer items-center gap-3 px-3 py-2 text-sm", i === at && "bg-secondary")}
            >
              <WalletAvatar address={tr.address} size={20} />
              <span className="min-w-0 flex-1 truncate font-bold">{tr.name || shortMint(tr.address)}</span>
              {tr.name && <span className="shrink-0 text-xs text-muted-foreground">{shortMint(tr.address)}</span>}
            </li>
          );
        })}
      </ul>
    </div>
  );
}

/** Choosing a perps market: a button showing the chosen one, opening a searchable list with each market's price, 24-hour change and highest leverage. */
export function MarketPicker({ markets, value, onChange }: { markets: PerpMarket[]; value: PerpMarket | null; onChange: (m: PerpMarket) => void }) {
  const t = useTranslations("perps");
  const [open, setOpen] = useState(false);
  return (
    <Popover open={open} onOpenChange={setOpen}>
      <PopoverTrigger asChild>
        <button
          type="button"
          aria-haspopup="listbox"
          aria-expanded={open}
          aria-label={t("market")}
          className="flex h-11 w-full items-center justify-between gap-2 border border-input bg-transparent px-3 text-sm outline-none transition-colors hover:border-primary focus-visible:border-ring focus-visible:ring-3 focus-visible:ring-ring/50"
        >
          {value ? (
            <span className="flex min-w-0 items-center gap-2">
              <MarketIcon market={value.name} symbol={value.symbol} size={20} />
              <span className="font-bold">{value.symbol}</span>
              <span className="tabular-nums text-muted-foreground">{fmtPrice(value.markPx)}</span>
            </span>
          ) : (
            <span className="text-muted-foreground">{t("chooseMarket")}</span>
          )}
          <ChevronDown className={cn("size-4 shrink-0 text-muted-foreground transition-transform duration-200", open && "rotate-180")} aria-hidden />
        </button>
      </PopoverTrigger>
      <PopoverContent align="start" className="w-[min(24rem,calc(100vw-2rem))] gap-0 rounded-none border border-border bg-popover p-0 ring-0">
        <MarketList
          markets={markets}
          value={value?.name ?? null}
          onPick={(m) => {
            onChange(m);
            setOpen(false);
          }}
        />
      </PopoverContent>
    </Popover>
  );
}
