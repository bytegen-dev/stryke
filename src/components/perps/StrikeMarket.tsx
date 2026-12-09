"use client";

import { ArrowLeft, Gauge, Layers, TrendingUp } from "lucide-react";
import Link from "next/link";
import { useTranslations } from "next-intl";
import { useEffect, useState } from "react";
import { CandleView } from "@/components/CandleView";
import { Section, StatTile } from "@/components/kit/kit";
import { MarketIcon } from "@/components/perps/MarketIcon";
import { StrikeOrder } from "@/components/perps/StrikeLive";
import { useMoney } from "@/components/SettingsProvider";
import { ChartLoading, TokenSkeleton } from "@/components/skeletons";
import type { StrikeMarket as Market } from "@/app/api/perps/strike/markets/route";

const solid = "cut-btn cut-btn-solid inline-flex h-11 items-center justify-center gap-2 whitespace-nowrap px-5 text-sm font-bold disabled:opacity-50";

/** One Strike market's page: its price, top leverage, its chart from Strike's candles, and the button that opens the order. `net` is Strike's testnet for the demo. */
export function StrikeMarket({ symbol, net }: { symbol: string; net: "mainnet" | "testnet" }) {
  const t = useTranslations("perps");
  const money = useMoney();
  const q = net === "testnet" ? "?net=testnet" : "";
  const [market, setMarket] = useState<Market | null | undefined>(undefined);
  const [available, setAvailable] = useState(0);
  const [ready, setReady] = useState(false);
  const [ordering, setOrdering] = useState(false);
  const [failed, setFailed] = useState(false);
  const back = net === "testnet" ? "/demo?tab=perps" : "/perps";
  const base = symbol.replace("-USD", "");

  useEffect(() => {
    fetch(`/api/perps/strike/markets${q}`, { cache: "no-store" })
      .then((r) => (r.ok ? r.json() : null))
      .then((j: { markets: Market[] } | null) => setMarket(j?.markets.find((m) => m.symbol === symbol) ?? null))
      .catch(() => setMarket(null));
    fetch(`/api/perps/strike/key${q}`, { cache: "no-store" })
      .then((r) => (r.ok ? r.json() : null))
      .then(async (k: { state?: string } | null) => {
        if (k?.state !== "ready") return;
        setReady(true);
        const a = await fetch(`/api/perps/strike/account${q}`, { cache: "no-store" }).then((r) => (r.ok ? r.json() : null));
        setAvailable(Number(a?.account?.available_balance) || 0);
      })
      .catch(() => {});
  }, [q, symbol]);

  if (market === undefined) return <TokenSkeleton />;
  return (
    <div className="flex flex-col gap-6">
      <Link href={back} className="inline-flex h-11 w-fit items-center gap-2 text-sm font-bold underline underline-offset-4 hover:text-primary"><ArrowLeft className="size-4" aria-hidden /> {t("strikeBack")}</Link>
      {market === null ? (
        <p className="text-sm text-muted-foreground text-pretty">{t("strikeNoMarket")}</p>
      ) : (
        <>
          <div className="flex flex-wrap items-center justify-between gap-4">
            <div className="flex items-center gap-3">
              <MarketIcon market={base} symbol={base} size={40} />
              <div className="flex flex-col">
                <h1 className="text-2xl font-bold">{base}</h1>
                <p className="text-sm text-muted-foreground">{market.name}</p>
              </div>
            </div>
            <button type="button" onClick={() => setOrdering(true)} disabled={!ready} className={solid}>{ready ? t("strikeNewPosition") : t("strikeConnectFirst")}</button>
          </div>
          <div className="grid grid-cols-2 gap-4">
            <StatTile icon={TrendingUp} label={t("strikePrice")} value={money(market.price, "USD")} />
            <StatTile icon={Gauge} label={t("strikeTopLeverage")} value={`${market.maxLeverage}x`} />
          </div>
          <Section title={t("strikePrice")} icon={Layers}>
            {failed ? (
              <ChartLoading className="h-[28rem] w-full" />
            ) : (
              <CandleView url={(r) => `/api/perps/strike/chart?symbol=${symbol}&range=${r}${net === "testnet" ? "&net=testnet" : ""}`} price={market.price} open={[]} closed={[]} onFail={() => setFailed(true)} />
            )}
          </Section>
          {ordering && <StrikeOrder net={net} initial={market} onClose={() => setOrdering(false)} onDone={() => setOrdering(false)} available={available} />}
        </>
      )}
    </div>
  );
}
