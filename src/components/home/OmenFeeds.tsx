"use client";

import { ArrowUpRight } from "lucide-react";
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
import { tokenHref } from "@/lib/tokens/href.ts";
import { cn } from "@/lib/utils";

const TABS = ["yours", "movers", "research", "news"] as const;
export type Tab = (typeof TABS)[number];

/** Where "all of them" goes for a part, if there is a screen for it. The panel shows it beside its Dashboard link. */
export const MORE: Partial<Record<Tab, { href: string; label: "allMovers" | "allResearch" }>> = {
  movers: { href: "/movers", label: "allMovers" },
  research: { href: "/research", label: "allResearch" },
};
/** A funding gap on a market this small or smaller is too thin to act on (the Research screen's own floor). */
const MIN_OI_USD = 500_000;

/** Each row comes in a moment after the one above. */
const Item = ({ i, children }: { i: number; children: ReactNode }) => (
  <li style={{ animationDelay: `${i * 60}ms` }} className="animate-in fade-in-0 slide-in-from-right-3 fill-mode-backwards duration-500 motion-reduce:animate-none">
    {children}
  </li>
);

/**
 * A line with two kinds of press: the whole line does one thing (asks the CoTrader, or goes somewhere), and what is drawn inside it can do another (a coin's name and
 * picture open the coin). The line's own press sits behind, and only what is marked `pointer-events-auto` inside it catches its own.
 */
function Line({ i, label, act, children, className }: { i: number; label: string; act: { onClick: () => void } | { href: string }; children: ReactNode; className?: string }) {
  const behind = "absolute inset-0 transition-colors hover:bg-primary/10 focus-visible:bg-primary/10 focus-visible:outline-none";
  return (
    <Item i={i}>
      <div className="relative">
        {"href" in act ? <Link href={act.href} aria-label={label} className={behind} /> : <button type="button" onClick={act.onClick} aria-label={label} className={cn(behind, "w-full")} />}
        <div className={cn("pointer-events-none relative flex items-center gap-3 px-4 py-3", className)}>{children}</div>
      </div>
    </Item>
  );
}

/** Waiting, refused or empty; else the rows, and where to see all of them. */
function Feed<T>({ load, rows, children }: { load: Loaded<T>; rows: number; children: ReactNode }) {
  const t = useTranslations("summon");
  if (load.state === "loading") return <RowsSkeleton rows={4} className="px-4" />;
  if (load.state === "error" || rows === 0) return <p className="px-4 py-4 text-sm leading-relaxed text-muted-foreground text-pretty">{t(load.state === "error" ? "unavailable" : "nothing")}</p>;
  return (
    <ul className="divide-y divide-border/60">{children}</ul>
  );
}

function Movers({ onAsk }: { onAsk: (text: string) => void }) {
  const t = useTranslations("summon");
  const money = useMoney();
  const [load] = useJson<{ rows: Mover[] }>("/api/movers?tier=mid&sort=hot");
  const rows = load.state === "ready" ? load.data.rows.slice(0, 5) : [];
  return (
    <Feed load={load} rows={rows.length}>
      {rows.map((m, i) => (
        <Line key={m.mint} i={i} label={`${m.symbol}. ${t("traded", { amount: money(m.volumeUsd, "USD") })}`} act={{ onClick: () => onAsk(moverAsk(m)) }}>
          <Link href={tokenHref(m.mint)} aria-label={t("open", { token: m.symbol })} className="pointer-events-auto shrink-0 transition-[scale] hover:scale-110">
            <TokenLogo from={[{ logo: m.logo ?? undefined }]} mint={m.mint} size={32} />
          </Link>
          <span className="flex min-w-0 flex-1 flex-col gap-0.5">
            <Link href={tokenHref(m.mint)} className="pointer-events-auto w-fit max-w-full truncate font-heading text-sm font-bold hover:text-primary hover:underline">{m.symbol}</Link>
            <span className="truncate text-xs text-muted-foreground">{t("traded", { amount: money(m.volumeUsd, "USD") })}</span>
          </span>
          {m.changePct !== null && <span className={cn("shrink-0 text-sm font-bold tabular-nums", m.changePct < 0 ? "text-destructive" : "text-primary")}>{`${m.changePct < 0 ? "−" : "+"}${Math.abs(m.changePct).toFixed(1)}%`}</span>}
        </Line>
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
    <Feed load={load} rows={rows.length}>
      {rows.map((r, i) => (
        <Line key={r.symbol} i={i} label={`${r.symbol}. ${t("fundingSides", { long: venue(r.longOn), short: venue(r.shortOn) })}`} act={{ href: "/research" }}>
          <span className="flex min-w-0 flex-1 flex-col gap-0.5">
            <Link href={`/perps?market=${encodeURIComponent(r.longOn ?? r.symbol)}`} className="pointer-events-auto w-fit max-w-full truncate font-heading text-sm font-bold hover:text-primary hover:underline">{r.symbol}</Link>
            <span className="text-xs text-muted-foreground text-pretty">{t("fundingSides", { long: venue(r.longOn), short: venue(r.shortOn) })}</span>
          </span>
          <span className="flex shrink-0 flex-col items-end gap-0.5 tabular-nums">
            <span className="text-sm font-bold text-primary">{`${r.spreadPts!.toFixed(1)}%`}</span>
            <span className="text-xs text-muted-foreground">{t("yearly")}</span>
          </span>
        </Line>
      ))}
    </Feed>
  );
}

/** Headlines. Pressing one asks the CoTrader about it; the arrow opens it where it was published. */
function News({ onAsk }: { onAsk: (text: string) => void }) {
  const t = useTranslations("summon");
  const [load] = useJson<{ rows: Headline[]; at: number }>("/api/news");
  const rows = load.state === "ready" ? load.data.rows : [];
  return (
    <Feed load={load} rows={rows.length}>
      {rows.map((h, i) => (
        <Line key={h.url} i={i} label={`${h.title}. ${h.source}`} act={{ onClick: () => onAsk(t("askNews", { title: h.title, source: h.source })) }} className="items-start">
          <span className="flex min-w-0 flex-1 flex-col gap-1">
            <span className="line-clamp-2 font-heading text-sm leading-snug font-bold text-pretty">{h.title}</span>
            <span className="truncate text-xs text-muted-foreground">{load.state === "ready" && `${h.source} · ${ago(h.at, load.data.at / 1000)}`}</span>
          </span>
          <a href={h.url} target="_blank" rel="noopener noreferrer nofollow" aria-label={t("openSource", { source: h.source })} className="pointer-events-auto mt-0.5 shrink-0 p-1 text-muted-foreground transition-colors hover:text-primary">
            <ArrowUpRight className="size-3.5" aria-hidden />
          </a>
        </Line>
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
export function OmenFeeds({ yours, onAsk, tab, onTab }: { yours: ReactNode; onAsk: (text: string) => void; tab: Tab; onTab: (tab: Tab) => void }) {
  const t = useTranslations("summon");
  return (
    <>
      {/* The same segmented control as the theme choice (ThemeSelector): a filled block that slides to the chosen name. */}
      {/* Filled so rows scroll under it, but 1px in from the left: the side panel's line lies under the panel there, and a filled row over it would break it. */}
      <div className="sticky top-0 z-10 ml-px border-b border-border bg-secondary p-2">
        <div role="tablist" className="relative grid grid-cols-4 border border-border">
          <span aria-hidden className="absolute inset-y-0 left-0 w-1/4 bg-primary transition-transform duration-300 ease-[cubic-bezier(0.34,1.3,0.5,1)] motion-reduce:transition-none" style={{ transform: `translateX(${TABS.indexOf(tab) * 100}%)` }} />
          {TABS.map((id) => (
            <button key={id} type="button" role="tab" aria-selected={tab === id} onClick={() => onTab(id)} className={cn("relative z-10 h-8 truncate px-1 text-xs transition-colors duration-300", tab === id ? "font-bold text-primary-foreground" : "text-muted-foreground hover:text-foreground")}>
              {t(`tab_${id}`)}
            </button>
          ))}
        </div>
      </div>
      <Grow>{tab === "yours" ? yours : tab === "movers" ? <Movers onAsk={onAsk} /> : tab === "research" ? <Research /> : <News onAsk={onAsk} />}</Grow>
    </>
  );
}
