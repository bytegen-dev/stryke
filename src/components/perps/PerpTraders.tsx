"use client";

import { ChevronLeft, ChevronRight, ExternalLink, Eye, MoreHorizontal, UserRoundPlus, Users } from "lucide-react";
import { useTranslations } from "next-intl";
import { Popover, PopoverContent, PopoverTrigger } from "@/components/ui/popover";
import { useCallback, useEffect, useRef, useState } from "react";
import { HyperliquidIcon } from "@/components/BrandIcons";
import { EmptyState, GainPill, Section } from "@/components/kit/kit";
import { Segments } from "@/components/perps/Segments";
import { TraderDialog } from "@/components/perps/TraderDialog";
import { WalletAvatar } from "@/components/kit/WalletAvatar";
import { useMoney } from "@/components/SettingsProvider";
import { TraderRowsSkeleton } from "@/components/skeletons";
import { shortMint } from "@/lib/format.ts";
import { WINDOWS, type Trader, type TraderSort, type Window } from "@/lib/perps/traders.ts";
import { cn } from "@/lib/utils";
import { useRemembered } from "@/components/useRemembered";

const PAGE = 10;
const link = "inline-flex h-11 items-center px-1 text-sm font-bold underline underline-offset-4 hover:text-primary";

/**
 * Hyperliquid's best traders by profit or return over the last day, week, month or all time, from its public leaderboard. Each row has Copy, which opens the copy dialog
 * for that trader (`onCopy`); a trader already being copied (`copying`) says so instead.
 */
export function PerpTraders({ onCopy, onWatch, copying = [], watching = [], className, openTrader, onTraderClosed }: { className?: string; openTrader?: Trader | null; onTraderClosed?: () => void; onCopy: (trader: Trader) => void; onWatch: (trader: Trader) => void; copying?: string[]; watching?: string[] }) {
  const t = useTranslations("perps");
  const c = useTranslations("common");
  const fmt = useMoney();
  const [window, setWindow] = useRemembered<Window>("traders-window", "month", WINDOWS);
  const [sort, setSort] = useRemembered<TraderSort>("traders-sort", "pnl", ["pnl", "roi"]);
  const [state, setState] = useState<{ key: string; traders: Trader[] } | "failed" | null>(null);
  const [page, setPage] = useState(0);
  const [chosen, setViewing] = useState<Trader | null>(null);
  // A trader found by search opens like one chosen from the list.
  const viewing = openTrader ?? chosen;
  const closeViewing = () => {
    setViewing(null);
    onTraderClosed?.();
  };
  /** True while the rows of the page being left slide out, before the next page's rows rise in. */
  const [leaving, setLeaving] = useState(false);
  const timer = useRef<ReturnType<typeof setTimeout> | null>(null);
  useEffect(() => () => void (timer.current && clearTimeout(timer.current)), []);
  const goTo = (n: number) => {
    if (leaving) return;
    setLeaving(true);
    timer.current = setTimeout(() => {
      setPage(n);
      setLeaving(false);
    }, 190);
  };
  const key = `${window}:${sort}`;

  const load = useCallback(() => {
    let alive = true;
    fetch(`/api/perps/traders?window=${window}&sort=${sort}&limit=50`, { cache: "no-store" })
      .then((r) => (r.ok ? (r.json() as Promise<{ traders: Trader[] }>) : Promise.reject(new Error("unavailable"))))
      .then((j) => alive && setState({ key, traders: j.traders }))
      .catch(() => alive && setState("failed"));
    return () => {
      alive = false;
    };
  }, [window, sort, key]);

  useEffect(() => load(), [load]);

  const traders = state && state !== "failed" && state.key === key ? state.traders : null;
  const windowName: Record<Window, string> = { day: t("tradersDay"), week: t("tradersWeek"), month: t("tradersMonth"), allTime: t("tradersAll") };
  return (
    <Section
      className={className}
      headerClassName="min-h-16 flex-wrap"
      info={t("tradersIntro")}
      icon={HyperliquidIcon}
      title={t("tradersTitle")}
      action={
        <div className="flex flex-wrap items-center gap-2 sm:justify-end">
          <Segments label={t("tradersWindow")} value={window} onChange={(v) => { setWindow(v); setPage(0); }} options={WINDOWS.map((w) => ({ id: w, text: windowName[w] }))} />
          <Segments label={t("tradersSort")} value={sort} onChange={(v) => { setSort(v); setPage(0); }} options={[{ id: "pnl", text: t("tradersProfit") }, { id: "roi", text: t("tradersReturn") }]} />
        </div>
      }
    >
      {state === "failed" ? (
        <EmptyState icon={Users} title={t("tradersUnread")} action={<button type="button" onClick={() => { setState(null); load(); }} className={link}>{c("tryAgain")}</button>}>
          {t("tradersUnreadText")}
        </EmptyState>
      ) : !traders ? (
        <TraderRowsSkeleton />
      ) : (
        <ul>
          {traders.slice(page * PAGE, page * PAGE + PAGE).map((tr, j) => {
            const i = page * PAGE + j;
            const already = copying.includes(tr.address);
            return (
              <li key={tr.address} style={{ "--i": j } as React.CSSProperties} className={cn(leaving ? "row-out" : "row-in", "flex flex-wrap items-center gap-x-3 gap-y-2 border-b border-border/60 px-3 py-3 sm:gap-x-4 sm:px-4 last:border-b-0")}>
                <span className="hidden w-6 shrink-0 text-xs tabular-nums text-muted-foreground sm:block">{i + 1}</span>
                <button type="button" onClick={() => setViewing(tr)} aria-label={tr.name || shortMint(tr.address)} className="group/who flex min-w-0 flex-1 basis-0 items-center gap-3 text-left sm:basis-40 sm:gap-4">
                  <WalletAvatar address={tr.address} size={36} />
                <div className="min-w-0 flex-1">
                  <p className="truncate text-sm font-bold transition-colors group-hover/who:text-primary">{tr.name || shortMint(tr.address)}</p>
                  <p className="truncate text-xs text-muted-foreground">{t("tradersAccount", { value: fmt(tr.accountValue, "USD") })}</p>
                </div>
                </button>
                <div className="order-last flex basis-full items-center justify-between gap-3 pl-12 sm:order-none sm:basis-auto sm:justify-start sm:pl-0">
                  <div className="sm:text-right">
                    <p className={cn("text-sm font-bold tabular-nums", tr.pnl[window] >= 0 ? "text-primary" : "text-destructive")}>
                      {tr.pnl[window] > 0 ? "+" : ""}
                      {fmt(tr.pnl[window], "USD")}
                    </p>
                    <p className="text-xs text-muted-foreground">{t("tradersProfitLabel")}</p>
                  </div>
                  <GainPill pct={tr.roi[window] * 100} />
                </div>
                <TraderMenu name={tr.name || shortMint(tr.address)} address={tr.address} following={already} watching={watching.includes(tr.address)} onFollow={() => onCopy(tr)} onWatch={() => onWatch(tr)} />
              </li>
            );
          })}
        </ul>
      )}
      {traders && traders.length > PAGE && (
        <div className="flex items-center justify-between gap-3 border-t border-border px-4 py-2">
          <button type="button" onClick={() => goTo(page - 1)} disabled={page === 0} className="group inline-flex h-9 items-center gap-1 px-1 text-sm font-bold transition-[color,transform] active:scale-95 hover:text-primary disabled:opacity-40"><ChevronLeft className="size-4 transition-transform group-hover:not-disabled:-translate-x-0.5" aria-hidden /> {t("tradersPrev")}</button>
          <span className="text-xs tabular-nums text-muted-foreground">{t("tradersPage", { page: page + 1, pages: Math.ceil(traders.length / PAGE) })}</span>
          <button type="button" onClick={() => goTo(page + 1)} disabled={(page + 1) * PAGE >= traders.length} className="group inline-flex h-9 items-center gap-1 px-1 text-sm font-bold transition-[color,transform] active:scale-95 hover:text-primary disabled:opacity-40">{t("tradersNext")} <ChevronRight className="size-4 transition-transform group-hover:not-disabled:translate-x-0.5" aria-hidden /></button>
        </div>
      )}
      {viewing && <TraderDialog key={viewing.address} trader={viewing} following={copying.includes(viewing.address)} watching={watching.includes(viewing.address)} onFollow={() => onCopy(viewing)} onWatch={() => onWatch(viewing)} onClose={closeViewing} />}
    </Section>
  );
}

/** The actions on a trader row, behind three dots: follow them, or look them up on Hyperliquid. */
function TraderMenu({ name, address, following, watching, onFollow, onWatch }: { name: string; address: string; following: boolean; watching: boolean; onFollow: () => void; onWatch: () => void }) {
  const t = useTranslations("perps");
  const [open, setOpen] = useState(false);
  const item = "group/item flex h-10 w-full whitespace-nowrap font-heading items-center gap-2.5 px-2.5 text-left text-sm font-bold transition-[background-color,transform] duration-150 hover:bg-secondary active:scale-[0.97] disabled:pointer-events-none disabled:opacity-40 [&_svg]:transition-transform [&_svg]:duration-200 hover:[&_svg]:translate-x-0.5";
  return (
    <Popover open={open} onOpenChange={setOpen}>
      <PopoverTrigger asChild>
        <button type="button" aria-label={t("tradersActions", { name })} className="corners-diag corners-diag-edge group grid size-9 shrink-0 place-items-center border border-border text-muted-foreground transition-[color,border-color,transform] duration-150 hover:border-primary/50 hover:text-foreground active:scale-90">
          <MoreHorizontal className="size-4 transition-transform duration-200 group-hover:scale-110 group-data-[state=open]:rotate-90" aria-hidden />
        </button>
      </PopoverTrigger>
      <PopoverContent align="end" className="w-60 gap-0 rounded-none border border-border bg-card p-1 shadow-none ring-0">
        <button type="button" disabled={following} onClick={() => { setOpen(false); onFollow(); }} className={item}>
          <UserRoundPlus className="size-4 shrink-0" aria-hidden /> {following ? t("tradersCopying") : t("tradersCopy")}
        </button>
        <button type="button" disabled={watching} onClick={() => { setOpen(false); onWatch(); }} className={item}>
          <Eye className="size-4 shrink-0" aria-hidden /> {watching ? t("tradersWatching") : t("tradersWatch")}
        </button>
        <a href={`https://app.hyperliquid.xyz/explorer/${address}`} target="_blank" rel="noreferrer" onClick={() => setOpen(false)} className={item}>
          <ExternalLink className="size-4 shrink-0" aria-hidden /> {t("tradersView")}
        </a>
      </PopoverContent>
    </Popover>
  );
}
