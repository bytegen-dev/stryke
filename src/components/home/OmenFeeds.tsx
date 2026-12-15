"use client";

import { ArrowUpRight, ChevronRight } from "lucide-react";
import Link from "next/link";
import { useTranslations } from "next-intl";
import { useEffect, useRef, useState, type ReactNode } from "react";
import { useJson, type Loaded } from "@/components/research/useJson";
import { useMoney } from "@/components/SettingsProvider";
import { RowsSkeleton } from "@/components/skeletons";
import { TokenLogo } from "@/components/TokenLogo";
import { ago } from "@/lib/ago.ts";
import { moverAsk, type Mover } from "@/lib/movers/movers.ts";
import type { Headline } from "@/lib/news/cryptopanic.ts";
import type { PerpMarket } from "@/lib/perps/markets.ts";
import { compareFunding } from "@/lib/research/funding.ts";
import { cn } from "@/lib/utils";

const TABS = ["yours", "movers", "research", "news"] as const;
type Tab = (typeof TABS)[number];
/** A funding gap on a market this small or smaller is too thin to act on (the Research screen's own floor). */
const MIN_OI_USD = 500_000;

const row = "group flex w-full items-center gap-3 px-4 py-3 text-left transition-colors hover:bg-primary/10 focus-visible:bg-primary/10 focus-visible:outline-none";

/** Each row comes in a moment after the one above. */
const Item = ({ i, children }: { i: number; children: ReactNode }) => (
  <li style={{ animationDelay: `${i * 60}ms` }} className="animate-in fade-in-0 slide-in-from-right-3 fill-mode-backwards duration-500 motion-reduce:animate-none">
    {children}
  </li>
);

/** Waiting, refused or empty; else the rows, and where to see all of them. */
function Feed<T>({ load, rows, more, children }: { load: Loaded<T>; rows: number; more?: { href: string; label: string }; children: ReactNode }) {
  const t = useTranslations("summon");
  if (load.state === "loading") return <RowsSkeleton rows={4} className="px-4" />;
  if (load.state === "error" || rows === 0) return <p className="px-4 py-4 text-sm leading-relaxed text-muted-foreground text-pretty">{t(load.state === "error" ? "unavailable" : "nothing")}</p>;
  return (
    <>
      <ul className="divide-y divide-border/60">{children}</ul>
      {more && (
        <Link href={more.href} className="flex items-center justify-end gap-1 border-t border-border/60 px-4 py-2.5 text-xs font-bold text-muted-foreground transition-colors hover:text-primary">
          {more.label}
          <ChevronRight className="size-3.5" aria-hidden />
        </Link>
      )}
    </>
  );
}

function Movers({ onAsk }: { onAsk: (text: string) => void }) {
  const t = useTranslations("summon");
  const money = useMoney();
  const [load] = useJson<{ rows: Mover[] }>("/api/movers?tier=mid&sort=hot");
  const rows = load.state === "ready" ? load.data.rows.slice(0, 5) : [];
  return (
    <Feed load={load} rows={rows.length} more={{ href: "/movers", label: t("allMovers") }}>
      {rows.map((m, i) => (
        <Item key={m.mint} i={i}>
          <button type="button" onClick={() => onAsk(moverAsk(m))} className={row}>
            <TokenLogo from={[{ logo: m.logo ?? undefined }]} mint={m.mint} size={32} />
            <span className="flex min-w-0 flex-1 flex-col gap-0.5">
              <span className="truncate font-heading text-sm font-bold">{m.symbol}</span>
              <span className="truncate text-xs text-muted-foreground">{t("traded", { amount: money(m.volumeUsd, "USD") })}</span>
            </span>
            {m.changePct !== null && <span className={cn("shrink-0 text-sm font-bold tabular-nums", m.changePct < 0 ? "text-destructive" : "text-primary")}>{`${m.changePct < 0 ? "−" : "+"}${Math.abs(m.changePct).toFixed(1)}%`}</span>}
          </button>
        </Item>
      ))}
    </Feed>
  );
}

type Venues = { venues: { hyperliquid: PerpMarket[]; jupiter: PerpMarket[]; phoenix: PerpMarket[] } };

/** The widest funding gaps between venues: the short of the Research screen. */
function Research() {
  const t = useTranslations("summon");
  const [load] = useJson<Venues>("/api/perps/markets?venue=all");
  const rows = load.state === "ready" ? compareFunding(load.data.venues, MIN_OI_USD).filter((r) => r.spreadPts !== null).slice(0, 5) : [];
  const venue = (name: string | null) => (name?.startsWith("jup:") ? "Jupiter" : name?.startsWith("phx:") ? "Phoenix" : "Hyperliquid");
  return (
    <Feed load={load} rows={rows.length} more={{ href: "/research", label: t("allResearch") }}>
      {rows.map((r, i) => (
        <Item key={r.symbol} i={i}>
          <Link href="/research" className={row}>
            <span className="flex min-w-0 flex-1 flex-col gap-0.5">
              <span className="truncate font-heading text-sm font-bold">{r.symbol}</span>
              <span className="text-xs text-muted-foreground text-pretty">{t("fundingSides", { long: venue(r.longOn), short: venue(r.shortOn) })}</span>
            </span>
            <span className="flex shrink-0 flex-col items-end gap-0.5 tabular-nums">
              <span className="text-sm font-bold text-primary">{`${r.spreadPts!.toFixed(1)}%`}</span>
              <span className="text-xs text-muted-foreground">{t("yearly")}</span>
            </span>
          </Link>
        </Item>
      ))}
    </Feed>
  );
}

/** Headlines, each read where it was published. */
function News() {
  const [load] = useJson<{ rows: Headline[]; at: number }>("/api/news");
  const rows = load.state === "ready" ? load.data.rows : [];
  return (
    <Feed load={load} rows={rows.length}>
      {rows.map((h, i) => (
        <Item key={h.url} i={i}>
          <a href={h.url} target="_blank" rel="noopener noreferrer nofollow" className={cn(row, "items-start")}>
            <span className="flex min-w-0 flex-1 flex-col gap-1">
              <span className="line-clamp-2 font-heading text-sm leading-snug font-bold text-pretty">{h.title}</span>
              <span className="truncate text-xs text-muted-foreground">{load.state === "ready" && `${h.source} · ${ago(h.at, load.data.at / 1000)}`}</span>
            </span>
            <ArrowUpRight className="mt-0.5 size-3.5 shrink-0 text-muted-foreground transition-colors group-hover:text-primary" aria-hidden />
          </a>
        </Item>
      ))}
    </Feed>
  );
}

/** Lets its height follow what is inside it, so a tab with more or fewer rows, or a feed that has just loaded, slides to its size instead of jumping. */
function Grow({ children }: { children: ReactNode }) {
  const inner = useRef<HTMLDivElement>(null);
  const [height, setHeight] = useState<number>();
  useEffect(() => {
    const el = inner.current;
    if (!el) return;
    const watch = new ResizeObserver(() => setHeight(el.offsetHeight));
    watch.observe(el);
    return () => watch.disconnect();
  }, []);
  return (
    <div style={{ height }} className="overflow-hidden transition-[height] duration-300 ease-out motion-reduce:transition-none">
      <div ref={inner}>{children}</div>
    </div>
  );
}

/** Omens in four parts: what is stirring in the person's own wallets, and then the market, summed up. A part is read when it is first opened. */
export function OmenFeeds({ yours, onAsk, empty }: { yours: ReactNode; onAsk: (text: string) => void; empty?: boolean }) {
  const t = useTranslations("summon");
  // Until the person has a wallet of their own, the first thing shown is the market, not an empty list.
  const [chosen, setTab] = useState<Tab | null>(null);
  const tab: Tab = chosen ?? (empty ? "movers" : "yours");
  return (
    <>
      {/* The same segmented control as the theme choice (ThemeSelector): a filled block that slides to the chosen name. */}
      {/* Filled so rows scroll under it, but 1px in from the left: the side panel's line lies under the panel there, and a filled row over it would break it. */}
      <div className="sticky top-0 z-10 ml-px border-b border-border bg-secondary p-2">
        <div role="tablist" className="relative grid grid-cols-4 border border-border">
          <span aria-hidden className="absolute inset-y-0 left-0 w-1/4 bg-primary transition-transform duration-300 ease-[cubic-bezier(0.34,1.3,0.5,1)] motion-reduce:transition-none" style={{ transform: `translateX(${TABS.indexOf(tab) * 100}%)` }} />
          {TABS.map((id) => (
            <button key={id} type="button" role="tab" aria-selected={tab === id} onClick={() => setTab(id)} className={cn("relative z-10 h-8 truncate px-1 text-xs transition-colors duration-300", tab === id ? "font-bold text-primary-foreground" : "text-muted-foreground hover:text-foreground")}>
              {t(`tab_${id}`)}
            </button>
          ))}
        </div>
      </div>
      <Grow>{tab === "yours" ? yours : tab === "movers" ? <Movers onAsk={onAsk} /> : tab === "research" ? <Research /> : <News />}</Grow>
    </>
  );
}
