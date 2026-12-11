"use client";

import { Flame } from "lucide-react";
import Link from "next/link";
import { useTranslations } from "next-intl";
import { useEffect, useState } from "react";
import { EmptyState, GainPill, Section } from "@/components/kit/kit";
import { MarketIcon } from "@/components/perps/MarketIcon";
import { useMoney } from "@/components/SettingsProvider";
import { RowsSkeleton } from "@/components/skeletons";
import { paperPerpHref } from "@/lib/paper/link.ts";
import type { HotMarket } from "@/lib/perps/hot.ts";

const compact = new Intl.NumberFormat("en-US", { notation: "compact", maximumFractionDigits: 1 });

/** The markets with the most trading over the last 24 hours, each opening its asset page. */
export function HotMarkets({ className }: { className?: string }) {
  const t = useTranslations("perps");
  const fmt = useMoney();
  const [markets, setMarkets] = useState<HotMarket[] | "failed" | null>(null);
  useEffect(() => {
    let alive = true;
    const load = () =>
      fetch("/api/perps/hot", { cache: "no-store" })
        .then((r) => (r.ok ? r.json() : Promise.reject(new Error("failed"))))
        .then((j: { markets: HotMarket[] }) => alive && setMarkets(j.markets))
        .catch(() => alive && setMarkets((m) => m ?? "failed"));
    void load();
    const id = setInterval(() => document.visibilityState === "visible" && void load(), 20_000);
    return () => {
      alive = false;
      clearInterval(id);
    };
  }, []);
  // The longest stretch the bars cover, shown top right so it's clear what they are measured over.
  const minutes = Array.isArray(markets) ? Math.max(0, ...markets.map((m) => m.flowMinutes ?? 0)) : 0;
  return (
    <Section
      icon={Flame}
      title={t("hotTitle")}
      info={t("hotIntro")}
      headerClassName="min-h-16"
      className={className}
      action={minutes > 0 ? <span className="text-xs tabular-nums text-muted-foreground">{t("hotRange", { minutes })}</span> : undefined}
    >
      {markets === "failed" ? (
        <EmptyState icon={Flame} title={t("hotUnread")}>{t("tradersUnreadText")}</EmptyState>
      ) : !markets ? (
        <RowsSkeleton rows={5} />
      ) : (
        <ul>
          {markets.map((m) => (
            <li key={m.name} className="border-b border-border/60 last:border-b-0">
              <Link href={paperPerpHref(m.name)} className="flex flex-col gap-2.5 px-4 py-3 transition-colors hover:bg-background/40">
                <div className="flex items-center gap-3">
                <MarketIcon market={m.name} symbol={m.symbol} size={28} />
                <div className="min-w-0 flex-1">
                  <p className="truncate text-sm font-bold">{m.symbol}</p>
                  <p className="text-xs tabular-nums text-muted-foreground">{fmt(m.markPx, "USD")}</p>
                </div>
                <div className="flex flex-col items-end gap-1">
                  {m.changePct !== null && <GainPill pct={m.changePct} />}
                  <span className="text-xs tabular-nums text-muted-foreground">{t("hotVolume", { amount: `$${compact.format(m.volumeUsd)}` })}</span>
                </div>
                </div>
                {m.buyShare !== null && <FlowBar share={m.buyShare} label={t("flowSplit", { buy: Math.round(m.buyShare), sell: Math.round(100 - m.buyShare), minutes: m.flowMinutes ?? 1 })} />}
              </Link>
            </li>
          ))}
        </ul>
      )}
    </Section>
  );
}

/** Buys against sells as one full-width bar: it starts at even and slides to the share, and slides again whenever the share changes. */
export function FlowBar({ share, label }: { share: number; label: string }) {
  const [shown, setShown] = useState(50);
  useEffect(() => {
    const id = setTimeout(() => setShown(share), 60);
    return () => clearTimeout(id);
  }, [share]);
  return (
    <div className="relative h-1.5 w-full overflow-hidden bg-destructive/60" role="img" aria-label={label} title={label}>
      <div className="h-full bg-primary transition-[width] duration-700 ease-out" style={{ width: `${shown}%` }} />
    </div>
  );
}
