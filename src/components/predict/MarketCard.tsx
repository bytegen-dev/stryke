"use client";

import Link from "next/link";
import { useTranslations } from "next-intl";
import { PolymarketIcon } from "@/components/BrandIcons";
import { Pill } from "@/components/kit/kit";
import { OddsBar } from "@/components/predict/OddsBar";
import { useMoney } from "@/components/SettingsProvider";
import { useAgo } from "@/components/useAgo";
import { stateOf, type PredictMarket } from "@/lib/predict/markets.ts";

/** One market in the list: the question, the chance of YES against NO, and how much is traded and how long is left. The whole card is the link. */
export function MarketCard({ market, now }: { market: PredictMarket; now: number }) {
  const t = useTranslations("predict");
  const money = useMoney();
  const ago = useAgo();
  const state = stateOf(market, now);
  const yes = Math.round(market.chance * 100);
  return (
    <Link href={`/demo/predict/${market.id}`} className="tex-hover corners corners-move group relative flex h-full flex-col gap-4 border border-border bg-secondary p-4 transition-colors duration-300 hover:border-primary/50 focus-visible:border-primary/50 focus-visible:outline-none">
      <div className="flex items-start justify-between gap-3">
        <span className="inline-flex items-center gap-1.5 border border-border bg-background/60 px-2 py-0.5 text-xs font-bold text-muted-foreground">
          {market.source && <PolymarketIcon className="size-3" />}
          {market.subject}
        </span>
        <Pill tone={state === "soon" ? "bad" : "muted"}>{state === "decided" || state === "closed" ? t(`state_${state}`) : t("endsIn", { time: ago.span(now, market.end) })}</Pill>
      </div>
      <h3 className="font-heading text-base font-medium leading-snug">{market.question}</h3>
      <div className="mt-auto flex flex-col gap-2">
        <div className="flex items-baseline justify-between gap-3 text-sm font-bold tabular-nums">
          <span className="text-primary">{t(market.upDown ? "upChance" : "yesChance", { pct: yes })}</span>
          <span className="text-accent">{t(market.upDown ? "downChance" : "noChance", { pct: 100 - yes })}</span>
        </div>
        <OddsBar chance={market.chance} />
        <p className="text-xs text-muted-foreground">
          {market.traders > 0 ? t("volumeLine", { volume: money(market.volume, "USD"), traders: market.traders }) : t("volumeOnly", { volume: money(market.volume, "USD") })}
        </p>
      </div>
    </Link>
  );
}
