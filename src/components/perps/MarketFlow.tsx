"use client";

import { ArrowDownUp } from "lucide-react";
import { useTranslations } from "next-intl";
import { useEffect, useState } from "react";
import { Section } from "@/components/kit/kit";
import { FlowBar } from "@/components/perps/HotMarkets";

const compact = new Intl.NumberFormat("en-US", { notation: "compact", maximumFractionDigits: 1 });

/** A market's 24-hour volume and the animated buy against sell bar over up to the last 30 minutes. */
export function MarketFlow({ market, volumeUsd }: { market: string; volumeUsd: number }) {
  const t = useTranslations("perps");
  const [share, setShare] = useState<number | null>(null);
  const [minutes, setMinutes] = useState(1);
  useEffect(() => {
    let alive = true;
    const load = () =>
      fetch(`/api/perps/flow?market=${encodeURIComponent(market)}`, { cache: "no-store" })
        .then((r) => (r.ok ? r.json() : null))
        .then((j: { buyShare: number | null; minutes: number | null } | null) => {
          if (!alive || !j) return;
          setShare(j.buyShare);
          if (j.minutes) setMinutes(j.minutes);
        })
        .catch(() => {});
    void load();
    const id = setInterval(() => document.visibilityState === "visible" && void load(), 30_000);
    return () => {
      alive = false;
      clearInterval(id);
    };
  }, [market]);
  const label = share === null ? "" : t("flowSplit", { buy: Math.round(share), sell: Math.round(100 - share), minutes });
  return (
    <Section icon={ArrowDownUp} title={t("volumeSplit")}>
      <div className="flex flex-col gap-3 px-4 py-3">
        <div className="flex items-center justify-between gap-3 text-xs tabular-nums text-muted-foreground">
          <span>{t("hotVolume", { amount: `$${compact.format(volumeUsd)}` })}</span>
          {share !== null && <span>{label}</span>}
        </div>
        {share !== null ? <FlowBar share={share} label={label} /> : <div className="h-1.5 w-full bg-border/60" />}
      </div>
    </Section>
  );
}
