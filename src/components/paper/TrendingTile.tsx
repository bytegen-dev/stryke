"use client";

import { Flame } from "lucide-react";
import { useEffect, useId, useMemo, useState } from "react";
import { TokenLogo } from "@/components/TokenLogo";
import { Skeleton } from "@/components/ui/skeleton";
import { useTokenBriefs } from "@/components/useTokenBriefs";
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

/**
 * The fourth tile on the paper trading screen: tokens trending on Solana, one at a time, each with its name, price over market cap, its prices behind it, and a button to trade
 * it. It moves to the next every ten seconds (and not while the pointer or focus is on it), the old one sliding out as the next slides in and its chart uncovering from the left.
 * A bar along the bottom shows how long this one has left, and each part of it jumps to its token. Where trending tokens cannot be read it shows nothing: there is nothing to ask
 * of the person.
 */
export function TrendingTile({ onTrade }: { onTrade: (token: TrendingPick) => void }) {
  const [tokens, setTokens] = useState<TrendingToken[] | null>(null);
  const [failed, setFailed] = useState(false);
  const [index, setIndex] = useState(0);
  const [paused, setPaused] = useState(false);
  const gradient = useId();
  const briefs = useTokenBriefs(useMemo(() => (tokens ?? []).map((t) => t.mint), [tokens]));

  useEffect(() => {
    let alive = true;
    void (async () => {
      try {
        const res = await fetch("/api/tokens/trending", { cache: "no-store" });
        const j = (await res.json().catch(() => null)) as { tokens?: TrendingToken[] } | null;
        if (!alive) return;
        if (res.ok && j?.tokens?.length) setTokens(j.tokens);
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
    const id = setTimeout(() => setIndex((i) => (i + 1) % tokens.length), EACH_MS);
    return () => clearTimeout(id);
  }, [tokens, paused, index]);

  if (failed) return null;
  const shell = "@container tex-hover relative flex h-full min-h-48 flex-col overflow-hidden border border-border bg-secondary transition-colors duration-300 hover:border-primary/50";
  if (!tokens) {
    return (
      <div className={cn(shell, "gap-3 p-4")} role="status" aria-busy="true">
        <span className="sr-only">Loading</span>
        <Skeleton className="h-3 w-20" />
        <Skeleton className="h-6 w-28" />
        <Skeleton className="h-7 w-24" />
        <Skeleton className="mt-auto h-9 w-full" />
      </div>
    );
  }

  return (
    <div className={shell} onMouseEnter={() => setPaused(true)} onMouseLeave={() => setPaused(false)} onFocusCapture={() => setPaused(true)} onBlurCapture={() => setPaused(false)} aria-roledescription="carousel" aria-label="Trending tokens">
      {tokens.map((t, i) => {
        const brief = briefs[t.mint];
        const active = i === index;
        const name = brief?.name || t.symbol;
        const up = (t.change24h ?? 0) >= 0;
        const label = t.symbol.length > 9 ? `${t.symbol.slice(0, 9)}…` : t.symbol;
        return (
          <div
            key={t.mint}
            aria-hidden={!active}
            // `inert` keeps a slide that is out of sight out of the tab order and away from screen readers
            inert={!active}
            className={cn(
              "absolute inset-0 flex flex-col gap-1.5 px-4 pb-6 pt-4 transition-[opacity,transform] duration-500 ease-out motion-reduce:transition-none",
              active ? "translate-x-0 opacity-100" : i < index ? "pointer-events-none -translate-x-8 opacity-0" : "pointer-events-none translate-x-8 opacity-0",
            )}
          >
            <Backdrop spark={t.spark} up={up} active={active} id={`${gradient}-${i}`} />
            <div className="relative flex items-start justify-between gap-3">
              <div className="flex min-w-0 flex-col gap-1.5">
                <div className="flex items-center gap-2 text-xs text-muted-foreground">
                  <Flame className="size-4 text-primary" strokeWidth={1.75} aria-hidden /> <span className="hidden @[14rem]:inline">Trending</span><span className="sr-only @[14rem]:hidden">Trending</span>
                </div>
                <div className="flex min-w-0 items-center gap-2">
                  {/* On a card too narrow for it, the picture, the word "Trending" and the "24h" give way to the name and the price. */}
                  <span className="hidden @[14rem]:inline-flex">
                    <TokenLogo logo={brief?.logo ?? null} alt={brief?.altLogos} mint={t.mint} size={22} />
                  </span>
                  <span className="truncate text-sm font-bold">{name}</span>
                </div>
                {t.change24h !== null && (
                  <span className={cn("text-xs font-bold tabular-nums", up ? "text-primary" : "text-destructive")}>
                    {fmtChange(t.change24h)} <span className="hidden font-normal text-muted-foreground @[14rem]:inline">24h</span>
                  </span>
                )}
              </div>
              {/* Price over market cap, top right. */}
              <div className="flex shrink-0 flex-col items-end text-right">
                <span className="font-heading text-lg font-bold leading-tight tabular-nums">{fmtPrice(t.priceUsd)}</span>
                <span className="text-xs text-muted-foreground">MC {fmtCompactUsd(t.marketCap)}</span>
              </div>
            </div>
            <button
              type="button"
              onClick={() => onTrade({ mint: t.mint, symbol: t.symbol, name, logo: brief?.logo ?? null })}
              className="relative mt-auto inline-flex h-9 w-full items-center justify-center border border-primary bg-primary px-3 text-sm font-bold text-primary-foreground transition-opacity hover:opacity-90"
            >
              Trade ${label}
            </button>
          </div>
        );
      })}
      {tokens.length > 1 && (
        <div className="absolute inset-x-4 bottom-2 z-10 flex gap-1">
          {tokens.map((t, i) => (
            <button key={t.mint} type="button" aria-label={`Show ${t.symbol}`} aria-current={i === index} onClick={() => setIndex(i)} className="group relative -my-1.5 flex h-4 flex-1 items-center">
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
