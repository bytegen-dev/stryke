"use client";

import { Flame } from "lucide-react";
import { useTranslations } from "next-intl";
import { useEffect, useId, useMemo, useState } from "react";
import { ScrambleText } from "@/components/kit/ScrambleText";
import { TokenLogo } from "@/components/TokenLogo";
import { SafetyBadge } from "@/components/safety/Safety";
import { Skeleton } from "@/components/ui/skeleton";
import { useTrendingPrices } from "@/components/useTrendingPrices";
import { fmtChange, fmtCompactUsd, fmtPrice } from "@/lib/tokens/format.ts";
import type { TrendingToken } from "@/lib/tokens/trending.ts";
import { cn } from "@/lib/utils";

/** A trending token, as the trade dialog starts from it. */
export interface TrendingPick {
  mint: string;
  symbol: string;
  name: string;
  logo: string | null;
}

/** How long each token stays up, in milliseconds. */
const EACH_MS = 10_000;

/** A smooth curve through the points (Catmull-Rom turned into Béziers), kept inside the picture so it never swings out of it. */
function curve(pts: (readonly [number, number])[]): string {
  const clamp = (y: number) => Math.min(38, Math.max(2, y));
  let d = `M${pts[0][0].toFixed(2)},${pts[0][1].toFixed(2)}`;
  for (let i = 0; i < pts.length - 1; i++) {
    const [p0, p1, p2, p3] = [pts[i - 1] ?? pts[i], pts[i], pts[i + 1], pts[i + 2] ?? pts[i + 1]];
    const c1 = [p1[0] + (p2[0] - p0[0]) / 6, clamp(p1[1] + (p2[1] - p0[1]) / 6)];
    const c2 = [p2[0] - (p3[0] - p1[0]) / 6, clamp(p2[1] - (p3[1] - p1[1]) / 6)];
    d += ` C${c1[0].toFixed(2)},${c1[1].toFixed(2)} ${c2[0].toFixed(2)},${c2[1].toFixed(2)} ${p2[0].toFixed(2)},${p2[1].toFixed(2)}`;
  }
  return d;
}

/**
 * The prices of the last day as an area and a line filling the card behind its words: stretched to the card, so it always fills it. It is uncovered from the left when its card
 * comes up. The stroke keeps its width however the picture is stretched.
 */
function Backdrop({ spark, up, active, id }: { spark: number[]; up: boolean; active: boolean; id: string }) {
  const geometry = useMemo(() => {
    if (spark.length < 2) return null;
    const lo = Math.min(...spark);
    const hi = Math.max(...spark);
    const span = hi - lo || 1;
    const pts = spark.map((v, i) => [(i / (spark.length - 1)) * 100, 34 - ((v - lo) / span) * 28] as const);
    const line = curve(pts);
    return { line, area: `${line} L100,40 L0,40 Z` };
  }, [spark]);
  if (!geometry) return null;
  return (
    <svg viewBox="0 0 100 40" preserveAspectRatio="none" aria-hidden className={cn("pointer-events-none absolute inset-x-0 bottom-0 h-[78%] w-full [mask-image:linear-gradient(to_bottom,transparent,black_38%)]", up ? "text-primary" : "text-destructive", active && "motion-safe:animate-[reveal-x_1.2s_cubic-bezier(0.3,0.7,0.2,1)_both]")}>
      <defs>
        <linearGradient id={id} x1="0" y1="0" x2="0" y2="1">
          <stop offset="0%" stopColor="currentColor" stopOpacity="0.3" />
          <stop offset="100%" stopColor="currentColor" stopOpacity="0.02" />
        </linearGradient>
      </defs>
      <path d={geometry.area} fill={`url(#${id})`} />
      <path d={geometry.line} fill="none" stroke="currentColor" strokeOpacity="0.75" strokeWidth="1.75" strokeLinejoin="round" strokeLinecap="round" vectorEffect="non-scaling-stroke" />
    </svg>
  );
}

const EMPTY: TrendingToken[] = [];

/**
 * The fourth tile on the paper trading screen: tokens trending on Solana, one at a time, each with its name, price over market cap, its prices behind it, and a button to trade
 * it. It moves to the next every ten seconds (and not while the pointer or focus is on it), the old one sliding out as the next slides in and its chart uncovering from the left.
 * A bar along the bottom shows how long this one has left, and each part of it jumps to its token. Where trending tokens cannot be read it shows nothing: there is nothing to ask
 * of the person.
 */
export function TrendingTile({ onTrade }: { onTrade: (token: TrendingPick) => void }) {
  const td = useTranslations("demo");
  const [fetched, setTokens] = useState<TrendingToken[] | null>(null);
  const [failed, setFailed] = useState(false);
  /** The token on show, and the one it replaced (kept for a moment so it can fade back under the new one). */
  const [view, setView] = useState({ index: 0, prev: -1 });
  const index = view.index;
  const go = (i: number) => setView((v) => (v.index === i ? v : { index: i, prev: v.index }));
  const [paused, setPaused] = useState(false);
  const gradient = useId();
  // The same price, market cap and change as the token's own page, read again every few seconds.
  const { tokens: priced, briefs } = useTrendingPrices(fetched ?? EMPTY, "solana");
  const tokens = fetched ? priced : null;

  useEffect(() => {
    let alive = true;
    void (async () => {
      try {
        const res = await fetch("/api/tokens/trending", { cache: "no-store" });
        const j = (await res.json().catch(() => null)) as { tokens?: TrendingToken[] } | null;
        if (!alive) return;
        if (res.ok && j?.tokens?.length) setTokens(j.tokens.slice(0, 6));
        else setFailed(true);
      } catch {
        if (alive) setFailed(true);
      }
    })();
    return () => {
      alive = false;
    };
  }, []);

  // The next token, ten seconds after this one came up (the clock starts again when the pointer leaves).
  useEffect(() => {
    if (!tokens || tokens.length < 2 || paused) return;
    const id = setTimeout(() => go((index + 1) % tokens.length), EACH_MS);
    return () => clearTimeout(id);
  }, [tokens, paused, index]);

  // The old token is dropped once the new one has covered it.
  useEffect(() => {
    if (view.prev < 0) return;
    const id = setTimeout(() => setView((v) => ({ ...v, prev: -1 })), 900);
    return () => clearTimeout(id);
  }, [view]);

  if (failed) return null;
  const shell = "@container tex-hover corners relative flex h-full min-h-[6.75rem] flex-col border border-border bg-secondary transition-colors duration-300 hover:border-primary/50";
  if (!tokens) {
    return (
      <div className={cn(shell, "justify-between px-4 py-3")} role="status" aria-busy="true">
        <span className="sr-only">{td("loading")}</span>
        <Skeleton className="h-4 w-24" />
        <Skeleton className="h-4 w-32" />
        <Skeleton className="h-8 w-full" />
      </div>
    );
  }

  return (
    <div className={shell} onMouseEnter={() => setPaused(true)} onMouseLeave={() => setPaused(false)} onFocusCapture={() => setPaused(true)} onBlurCapture={() => setPaused(false)} aria-roledescription="carousel" aria-label={td("hotTokens")}>
      {/* The slides and the sweep between them are clipped to the card by this layer, not by the card, so the corner marks can sit on its edge. Its own stacking context keeps them under the marks. */}
      <div className="absolute inset-0 z-0 overflow-hidden">
        {tokens.map((t, i) => {
          const brief = briefs[t.mint];
          const active = i === index;
          const leaving = i === view.prev;
          const rise = (delay: number) => (active ? { className: "motion-safe:animate-[hot-row_480ms_cubic-bezier(0.2,0.7,0.2,1)_both]", style: { animationDelay: `${delay}ms` } } : { className: "", style: undefined });
          const name = brief?.name || t.symbol;
          const up = (t.change24h ?? 0) >= 0;
          const label = t.symbol.length > 7 ? `${t.symbol.slice(0, 7)}…` : t.symbol;
          return (
            <div
              key={t.mint}
              aria-hidden={!active}
              // `inert` keeps a slide that is out of sight out of the tab order and away from screen readers
              inert={!active}
              className={cn(
                "absolute inset-0 flex flex-col justify-between px-4 pb-4 pt-3",
                active ? "z-10 bg-secondary motion-safe:animate-[hot-in_720ms_cubic-bezier(0.6,0,0.2,1)_both]" : leaving ? "pointer-events-none z-0 motion-safe:animate-[hot-out_520ms_ease-in_100ms_both]" : "pointer-events-none invisible opacity-0",
              )}
            >
              <Backdrop spark={t.spark} up={up} active={active} id={`${gradient}-${i}`} />
              <div className={cn("relative flex items-center justify-between gap-3", rise(200).className)} style={rise(200).style}>
                <div className="flex items-center gap-2 text-xs text-muted-foreground">
                  <Flame className="size-4 text-primary" strokeWidth={1.75} aria-hidden /> <span className="hidden @[14rem]:inline">{td("hot")}</span>
                  <span className="sr-only @[14rem]:hidden">{td("hot")}</span>
                </div>
                {/* Price over market cap, top right. */}
                <span className="font-heading text-base font-bold leading-none tabular-nums">{active ? <ScrambleText key={`price-${index}`} text={fmtPrice(t.priceUsd)} /> : fmtPrice(t.priceUsd)}</span>
              </div>
              <div className={cn("relative flex items-center justify-between gap-3", rise(280).className)} style={rise(280).style}>
                <div className="flex min-w-0 items-center gap-2">
                  {/* On a card too narrow for it, the picture and the word "Hot" give way to the name and the price. */}
                  <span className="hidden @[14rem]:inline-flex">
                    <TokenLogo from={[t.logo, brief]} mint={t.mint} size={18} />
                  </span>
                  <span className="truncate text-sm font-bold">{active ? <ScrambleText key={`name-${index}`} text={name} /> : name}</span>
                  <SafetyBadge safety={t.safety} />
                </div>
                <span className="shrink-0 text-xs text-muted-foreground">MC {fmtCompactUsd(t.marketCap)}</span>
              </div>
              <div className={cn("relative flex items-center justify-between gap-2", rise(360).className)} style={rise(360).style}>
                {t.change24h !== null ? <span className={cn("text-xs font-bold tabular-nums", up ? "text-primary" : "text-destructive")}>{fmtChange(t.change24h)}</span> : <span />}
                <button
                  type="button"
                  onClick={() => onTrade({ mint: t.mint, symbol: t.symbol, name, logo: brief?.logo ?? null })}
                  className="inline-flex h-8 min-w-0 items-center border border-primary bg-primary px-3 text-xs font-bold text-primary-foreground transition-opacity hover:opacity-90"
                >
                  <span className="truncate">Trade ${label}</span>
                </button>
              </div>
            </div>
          );
        })}
        {/* The bright edge that rides in front of the new token as it is uncovered. */}
        {view.prev >= 0 && <span key={view.index} aria-hidden className="pointer-events-none absolute inset-y-0 z-20 w-16 -skew-x-45 bg-[linear-gradient(to_left,var(--primary),color-mix(in_srgb,var(--primary)_28%,transparent)_3px,transparent)] motion-safe:animate-[hot-scan_720ms_cubic-bezier(0.6,0,0.2,1)_both] motion-reduce:hidden" />}
      </div>
      {tokens.length > 1 && (
        <div className="absolute inset-x-4 bottom-1 z-30 flex gap-1">
          {tokens.map((t, i) => (
            <button key={t.mint} type="button" aria-label={td("showToken", { symbol: t.symbol })} aria-current={i === index} onClick={() => go(i)} className="group relative -my-1.5 flex h-4 flex-1 items-center">
              <span className="relative h-[3px] w-full overflow-hidden bg-border transition-colors group-hover:bg-muted-foreground/40">
                {i === index && !paused && <span key={`${index}-${paused}`} className="absolute inset-0 origin-left bg-primary motion-safe:animate-[bar-grow_10s_linear_both] motion-reduce:scale-x-100" />}
                {i === index && paused && <span className="absolute inset-0 bg-primary" />}
              </span>
            </button>
          ))}
        </div>
      )}
    </div>
  );
}
