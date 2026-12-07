"use client";

import { cn } from "@/lib/utils";
import { WrapRow } from "@/components/kit/WrapRow";
import { paperPerpHref } from "@/lib/paper/link.ts";
import { ArrowLeft, Coins, FlaskConical, Gauge, Layers, Percent, Search, TrendingUp } from "lucide-react";
import { useRouter } from "next/navigation";
import { useTranslations } from "next-intl";
import { useState } from "react";
import { Pill, Section, StatTile } from "@/components/kit/kit";
import { MarketIcon } from "@/components/perps/MarketIcon";
import { PerpOrderDialog } from "@/components/perps/PerpOrderDialog";
import { PerpCloseDialog } from "@/components/perps/PerpPositionDialogs";
import { MarketFlow } from "@/components/perps/MarketFlow";
import { PerpTrades } from "@/components/perps/PerpTrades";
import { usePaperPerps } from "@/components/perps/usePaperPerps";
import { TokenSkeleton } from "@/components/skeletons";
import { PerpChart } from "@/components/perps/PerpChart";
import { fmtChange, fmtCompactUsd, fmtPrice } from "@/lib/tokens/format.ts";

/** Funding for an hour as a percent with its sign, to four decimals: "+0.0013%". */
const fmtFunding = (f: number) => `${f >= 0 ? "+" : "-"}${Math.abs(f * 100).toFixed(4)}%`;

/**
 * A perps market's demo trading page, the perps counterpart of a token's: its price and the day's move, its chart from Hyperliquid's candles, its volume, open interest,
 * funding and highest leverage, one button to open (or add to) a position, and your positions and finished trades on it.
 */
export function PerpMarketPanel({ market }: { market: string }) {
  const nav = useTranslations("nav");
  const t = useTranslations("perps");
  const c = useTranslations("common");
  const router = useRouter();
  const { account, markets, byName, failed, act, retry, needsWallet } = usePaperPerps();
  const [ordering, setOrdering] = useState(false);
  const [closing, setClosing] = useState(false);

  const back = (
    <button type="button" onClick={() => router.back()} className="group inline-flex w-fit items-center gap-2 text-sm text-muted-foreground transition-colors hover:text-foreground">
      <ArrowLeft className="size-4 transition-transform duration-200 ease-out group-hover:-translate-x-1 group-focus-visible:-translate-x-1" aria-hidden /> {c("back")}
    </button>
  );

  const m = byName.get(market) ?? null;
  if (needsWallet) {
    return (
      <div className="flex flex-col gap-6">
        {back}
        <Section title={t("connectToPractice")} icon={Search}>
          <div className="flex flex-col items-start gap-3 p-4">
            <p className="text-sm leading-relaxed text-muted-foreground">{t("connectText")}</p>
            <button type="button" onClick={() => router.push("/demo")} className="cut-btn cut-btn-solid inline-flex h-10 items-center px-5 text-sm font-bold">{t("connectWallet")}</button>
          </div>
        </Section>
      </div>
    );
  }
  if (!markets || !account) {
    if (!failed)
      return (
        <div className="flex flex-col gap-6">
          <TokenSkeleton />
        </div>
      );
  }
  if (!m || !account) {
    const missing = Boolean(markets) && !m;
    return (
      <div className="flex flex-col gap-6">
        {back}
        <Section title={missing ? t("noMarket") : t("loadFailed")} icon={Search}>
          <div className="flex flex-col items-start gap-3 p-4">
            <p className="text-sm leading-relaxed text-muted-foreground">{missing ? t("noMarketText") : t("pricesUnread")}</p>
            {!missing && (
              <button type="button" onClick={retry} className="cut-btn cut-btn-solid inline-flex h-10 items-center px-5 text-sm font-bold">
                {c("tryAgain")}
              </button>
            )}
          </div>
        </Section>
      </div>
    );
  }

  const change = m.prevDayPx ? ((m.markPx - m.prevDayPx) / m.prevDayPx) * 100 : null;
  const held = account.positions.find((p) => p.market === m.name) ?? null;

  return (
    <div className="flex flex-col gap-6">
      {back}

      <WrapRow
        main={
          <>
        <div className="flex min-w-0 items-center gap-4">
          <MarketIcon market={m.name} symbol={m.symbol} size={56} />
          <div className="flex min-w-0 flex-col gap-1">
            <div className="flex min-w-0 flex-wrap items-center gap-x-3 gap-y-1">
              <h1 className="truncate font-heading text-2xl font-medium tracking-tight sm:text-3xl">{m.symbol}</h1>
              <span className="inline-flex h-6 shrink-0 items-center gap-1.5 border border-primary/40 bg-primary/10 px-2 text-xs font-bold text-primary">
                <FlaskConical className="size-3.5" aria-hidden /> {nav("demo")}
              </span>
            </div>
            <span className="text-sm text-muted-foreground">
              {t.rich("perpsOn", {
                x: m.maxLeverage,
                hl: () => (
                  <a href={`https://app.hyperliquid.xyz/trade/${encodeURIComponent(m.name).replace(/%3A/g, ":")}`} target="_blank" rel="noopener noreferrer" className="underline underline-offset-4 transition-colors hover:text-foreground">
                    HL
                  </a>
                ),
                max: (chunks) => <span className="whitespace-nowrap">{chunks}</span>,
              })}
            </span>
          </div>
        </div>
          </>
        }
        aside={(wrapped) => (
          <div className={cn("flex flex-col gap-1", wrapped ? "items-start" : "items-end")}>
          <span className="font-heading text-3xl font-bold tabular-nums">{fmtPrice(m.markPx)}</span>
          <Pill tone={change === null ? "muted" : change >= 0 ? "good" : "bad"}>{t("changeToday", { change: fmtChange(change) })}</Pill>
          </div>
        )}
      />

      <div className="flex flex-wrap items-center gap-3">
        <button type="button" onClick={() => setOrdering(true)} className="cut-btn cut-btn-solid inline-flex h-11 items-center px-6 text-sm font-bold">
          {held ? t(held.side === "long" ? "addToLong" : "addToShort") : t("openPosition")}
        </button>
        {/* Closing is the sell side: the danger colour, the same cut shape and height as the button beside it. */}
        {held && (
          <button type="button" onClick={() => setClosing(true)} className="cut-btn cut-btn-danger inline-flex h-11 items-center px-6 text-sm font-bold">
            {t("closePosition")}
          </button>
        )}
      </div>

      <PerpChart market={m} />

      <dl className="grid auto-rows-fr grid-cols-2 gap-3 lg:grid-cols-4">
        <StatTile icon={TrendingUp} label={t("vol24")} value={fmtCompactUsd(m.dayVolumeUsd)} />
        <StatTile icon={Layers} label={t("openInterest")} value={fmtCompactUsd(m.openInterestUsd)} />
        <StatTile icon={Percent} label={t("funding")} value={fmtFunding(m.fundingHourly)} hint={m.fundingHourly >= 0 ? t("fundingLongs") : t("fundingShorts")} />
        <StatTile icon={Gauge} label={t("leverage")} value={t("upToLev", { x: m.maxLeverage })} />
      </dl>

      <MarketFlow market={m.name} volumeUsd={m.dayVolumeUsd} />

      <PerpTrades account={account} markets={markets} byName={byName} act={act} market={m.name} empty={{ text: t("emptyMarket", { symbol: m.symbol }), action: <button type="button" onClick={() => setOrdering(true)} className="inline-flex h-11 items-center px-1 text-sm font-bold underline underline-offset-4 hover:text-primary">{t("openPosition")}</button> }} />

      <p className="flex items-center gap-1.5 text-xs leading-relaxed text-muted-foreground">
        <Coins className="size-3.5 shrink-0" aria-hidden /> {t("demoMarketNote")}
      </p>

      {closing && held && <PerpCloseDialog key={held.id} position={held} onClose={() => setClosing(false)} act={act} />}
      {ordering && markets && <PerpOrderDialog chartHref={paperPerpHref} key={m.name} open onClose={() => setOrdering(false)} markets={markets} balance={account.balance} act={act} initial={m} positions={account.positions} />}
    </div>
  );
}
