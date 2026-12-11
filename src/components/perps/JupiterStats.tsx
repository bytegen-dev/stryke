"use client";

import { ArrowDownUp, Droplets, Layers } from "lucide-react";
import { useTranslations } from "next-intl";
import { useEffect, useState } from "react";
import { Section, StatTile } from "@/components/kit/kit";
import { FlowBar } from "@/components/perps/HotMarkets";
import type { JupStats } from "@/lib/perps/jupiterStats.ts";
import { fmtCompactUsd } from "@/lib/tokens/format.ts";

/** What Jupiter's pool holds for a market, read from the chain and refreshed while the page is open. Null while loading, or for a market the pool doesn't list. */
export function useJupiterStats(market: string): JupStats | null {
  const [stats, setStats] = useState<JupStats | null>(null);
  useEffect(() => {
    if (!market) return;
    let alive = true;
    const load = () =>
      fetch("/api/perps/jupiter/stats", { cache: "no-store" })
        .then((r) => (r.ok ? r.json() : null))
        .then((j: { stats: Record<string, JupStats> } | null) => {
          if (alive && j) setStats(j.stats[market] ?? null);
        })
        .catch(() => {});
    void load();
    const id = setInterval(() => document.visibilityState === "visible" && void load(), 60_000);
    return () => {
      alive = false;
      clearInterval(id);
    };
  }, [market]);
  return stats;
}

/** The stat tiles Jupiter can fill from the chain: the size open on both sides, and how much of the pool is lent out. */
export function JupiterStatTiles({ stats }: { stats: JupStats | null }) {
  const t = useTranslations("perps");
  if (!stats) return null;
  return (
    <>
      <StatTile icon={Layers} label={t("openInterest")} value={fmtCompactUsd(stats.longUsd + stats.shortUsd)} />
      <StatTile icon={Droplets} label={t("poolUsed")} value={`${(stats.utilization * 100).toFixed(1)}%`} hint={t("poolUsedHint")} />
    </>
  );
}

/** The longs against the shorts as one bar, the Jupiter counterpart of the volume split. */
export function JupiterSplit({ stats }: { stats: JupStats | null }) {
  const t = useTranslations("perps");
  if (!stats) return null;
  const total = stats.longUsd + stats.shortUsd;
  const share = total > 0 ? (stats.longUsd / total) * 100 : 50;
  const label = t("longShortSplit", { long: Math.round(share), short: Math.round(100 - share) });
  return (
    <Section icon={ArrowDownUp} title={t("longShort")}>
      <div className="flex flex-col gap-3 px-4 py-3">
        <div className="flex items-center justify-between gap-3 text-xs tabular-nums text-muted-foreground">
          <span>{t("jupLongs", { amount: fmtCompactUsd(stats.longUsd) })}</span>
          <span>{t("jupShorts", { amount: fmtCompactUsd(stats.shortUsd) })}</span>
        </div>
        <FlowBar share={share} label={label} />
      </div>
    </Section>
  );
}
