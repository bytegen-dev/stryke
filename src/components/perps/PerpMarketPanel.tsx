"use client";

import { cn } from "@/lib/utils";
import { WrapRow } from "@/components/kit/WrapRow";
import { paperPerpHref } from "@/lib/paper/link.ts";
import { ArrowLeft, Ban, Coins, FlaskConical, Gauge, Layers, Percent, Search, Settings, TrendingUp } from "lucide-react";
import { useRouter } from "next/navigation";
import { useTranslations } from "next-intl";
import { useEffect, useState } from "react";
import { Pill, Section, StatTile } from "@/components/kit/kit";
import { MarketIcon } from "@/components/perps/MarketIcon";
import { PerpsSettingsDialog } from "@/components/perps/PerpsSettingsDialog";
import { PerpOrderDialog } from "@/components/perps/PerpOrderDialog";
import { PerpCloseDialog } from "@/components/perps/PerpPositionDialogs";
import { MarketFlow } from "@/components/perps/MarketFlow";
import { JupiterSplit, JupiterStatTiles, useJupiterStats } from "@/components/perps/JupiterStats";
import { TestSolNotice } from "@/components/perps/TestSolNotice";
import { PerpTrades } from "@/components/perps/PerpTrades";
import { usePaperPerps } from "@/components/perps/usePaperPerps";
import { bareName, chainName, venueOf, type Venue } from "@/lib/perps/venueNames.ts";
import { usePerpProvider } from "@/components/perps/usePerpProvider";
import { TokenSkeleton } from "@/components/skeletons";
import { StrikeMarket } from "@/components/perps/StrikeMarket";
import { PerpChart } from "@/components/perps/PerpChart";
import { fmtChange, fmtCompactUsd, fmtPrice } from "@/lib/tokens/format.ts";

/** Funding for an hour as a percent with its sign, to four decimals: "+0.0013%". */
const fmtFunding = (f: number) => `${f >= 0 ? "+" : "-"}${Math.abs(f * 100).toFixed(4)}%`;

/**
 * A perps market's demo trading page, the perps counterpart of a token's: its price and the day's move, its chart from Hyperliquid's candles, its volume, open interest,
 * funding and highest leverage, one button to open (or add to) a position, and your positions and finished trades on it.
 */
/** The market page of the chosen provider: Strike's own, on its testnet for the demo, or the shared demo account's. */
export function PerpMarketPanel({ market }: { market: string }) {
  const { provider } = usePerpProvider();
  return provider === "strike" ? <StrikeMarket symbol={`${bareName(market)}-USD`} net="testnet" /> : <DemoMarketPanel market={market} />;
}

function DemoMarketPanel({ market }: { market: string }) {
  const { provider } = usePerpProvider();
  const router = useRouter();
  const venue: Venue = provider === "jupiter" || provider === "phoenix" ? provider : "hyperliquid";
  // A link to a market that names its provider ("jup:BTC") opens on that provider, whatever is chosen. But once the person changes the provider while on the page, the page
  // follows their choice: the same market on the provider they picked.
  const [landed] = useState(provider);
  const [followed, setFollowed] = useState(false);
  if (provider !== landed && !followed) setFollowed(true);
  const named = !followed && /^(jup|phx):/.test(market) ? market : chainName(venue, bareName(market));
  // The address follows too, so a reload shows the same page.
  useEffect(() => {
    if (followed && named !== market) router.replace(paperPerpHref(named));
  }, [followed, named, market, router]);
  return <VenueMarket market={named} venue={venueOf(named)} />;
}

type Source = ReturnType<typeof usePaperPerps>;

/** One market on the shared on-chain demo account, priced by its provider. */
function VenueMarket({ market, venue }: { market: string; venue: Venue }) {
  return <MarketView market={market} source={usePaperPerps(venue)} jupiter={venue === "jupiter"} venue={venue} />;
}

function MarketView({ market, source, jupiter = false, venue = "hyperliquid" }: { market: string; source: Source; jupiter?: boolean; venue?: Venue }) {
  const nav = useTranslations("nav");
  const t = useTranslations("perps");
  const c = useTranslations("common");
  const router = useRouter();
  const { account, markets, byName, failed, act, retry, needsWallet } = source;
  const [ordering, setOrdering] = useState(false);
  const [closing, setClosing] = useState(false);

  const [settingsOpen, setSettingsOpen] = useState(false);
  const jupStats = useJupiterStats(jupiter ? bareName(market) : "");
  const back = (
    <div className="flex items-center justify-between gap-3">
      <button type="button" onClick={() => router.back()} className="group inline-flex w-fit items-center gap-2 text-sm text-muted-foreground transition-colors hover:text-foreground">
        <ArrowLeft className="size-4 transition-transform duration-200 ease-out group-hover:-translate-x-1 group-focus-visible:-translate-x-1" aria-hidden /> {c("back")}
      </button>
      <button type="button" onClick={() => setSettingsOpen(true)} aria-label={t("settingsOpen")} className="group inline-flex h-10 shrink-0 items-center gap-2 border border-border px-3 text-sm font-bold transition-colors hover:border-primary/50">
        <Settings className="size-4 transition-transform duration-300 group-hover:rotate-90" aria-hidden /> <span className="hidden sm:inline">{t("options")}</span>
      </button>
      <PerpsSettingsDialog open={settingsOpen} onClose={() => setSettingsOpen(false)} mode="demo" />
    </div>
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
    if (missing) {
      const symbol = market.includes(":") ? market.split(":")[1] : market;
      const providerName = venue === "jupiter" ? "Jupiter" : venue === "phoenix" ? "Phoenix" : "Hyperliquid";
      return (
        <div className="flex flex-col gap-6">
          {back}
          <section aria-label={t("unavailableTitle", { symbol, provider: providerName })} className="relative flex flex-col items-center gap-5 overflow-hidden border border-dashed border-border bg-secondary px-6 py-12 text-center">
            <div className="relative">
              <div className="opacity-40 grayscale"><MarketIcon market={market} symbol={symbol} size={72} /></div>
              <span className="absolute -right-2 -bottom-2 grid size-8 place-items-center border border-destructive/60 bg-background text-destructive"><Ban className="size-4" aria-hidden /></span>
            </div>
            <div className="flex max-w-md flex-col gap-2">
              <h1 className="font-heading text-2xl font-medium tracking-tight text-balance">{t("unavailableTitle", { symbol, provider: providerName })}</h1>
              <p className="text-sm leading-relaxed text-muted-foreground text-pretty">{t("unavailableText", { symbol, provider: providerName })}</p>
            </div>
            <div className="flex flex-wrap items-center justify-center gap-4">
              <button type="button" onClick={() => setSettingsOpen(true)} className="cut-btn cut-btn-solid inline-flex h-11 items-center px-6 text-sm font-bold">{t("changeProvider")}</button>
              <button type="button" onClick={() => router.push("/demo?tab=perps")} className="inline-flex h-11 items-center px-1 text-sm font-bold underline underline-offset-4 hover:text-primary">{t("browseMarkets", { provider: providerName })}</button>
            </div>
          </section>
        </div>
      );
    }
    return (
      <div className="flex flex-col gap-6">
        {back}
        <Section title={missing ? t("noMarket") : t("loadFailed")} icon={Search}>
          <div className="flex flex-col items-start gap-3 p-4">
            <p className="text-sm leading-relaxed text-muted-foreground">{missing ? t(jupiter ? "noMarketTextJup" : "noMarketText") : t(jupiter ? "pricesUnreadJup" : "pricesUnread")}</p>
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
      <TestSolNotice />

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
              {venue === "phoenix"
                ? t.rich("perpsOnPhx", {
                    x: m.maxLeverage,
                    phx: () => (
                      <a href="https://app.phoenix.trade" target="_blank" rel="noopener noreferrer" className="underline underline-offset-4 transition-colors hover:text-foreground">
                        Phoenix
                      </a>
                    ),
                    max: (chunks) => <span className="whitespace-nowrap">{chunks}</span>,
                  })
                : jupiter
                ? t.rich("perpsOnJup", {
                    x: m.maxLeverage,
                    jup: () => (
                      <a href="https://jup.ag/perps" target="_blank" rel="noopener noreferrer" className="underline underline-offset-4 transition-colors hover:text-foreground">
                        Jupiter
                      </a>
                    ),
                    max: (chunks) => <span className="whitespace-nowrap">{chunks}</span>,
                  })
                : t.rich("perpsOn", {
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

      <PerpChart market={m} open={account.positions.filter((p) => p.market === m.name)} closed={account.history.filter((h) => h.market === m.name)} />

      <dl className="grid auto-rows-fr grid-cols-2 gap-3 lg:grid-cols-4">
        {!jupiter && <StatTile icon={TrendingUp} label={t("vol24")} value={fmtCompactUsd(m.dayVolumeUsd)} />}
        {!jupiter && <StatTile icon={Layers} label={t("openInterest")} value={fmtCompactUsd(m.openInterestUsd)} />}
        {!jupiter && <StatTile icon={Percent} label={t("funding")} value={fmtFunding(m.fundingHourly)} hint={m.fundingHourly >= 0 ? t("fundingLongs") : t("fundingShorts")} />}
        {jupiter && <JupiterStatTiles stats={jupStats} />}
        <StatTile icon={Gauge} label={t("leverage")} value={t("upToLev", { x: m.maxLeverage })} />
      </dl>

      {venue === "hyperliquid" && <MarketFlow market={m.name} volumeUsd={m.dayVolumeUsd} />}
      {jupiter && <JupiterSplit stats={jupStats} />}

      <PerpTrades account={account} markets={markets} byName={byName} act={act} market={m.name} empty={{ text: t("emptyMarket", { symbol: m.symbol }), action: <button type="button" onClick={() => setOrdering(true)} className="inline-flex h-11 items-center px-1 text-sm font-bold underline underline-offset-4 hover:text-primary">{t("openPosition")}</button> }} />

      <p className="flex items-center gap-1.5 text-xs leading-relaxed text-muted-foreground">
        <Coins className="size-3.5 shrink-0" aria-hidden /> {t(venue === "phoenix" ? "demoMarketNotePhx" : jupiter ? "demoMarketNoteJup" : "demoMarketNote")}
      </p>

      {closing && held && <PerpCloseDialog key={held.id} position={held} onClose={() => setClosing(false)} act={act} />}
      {ordering && markets && <PerpOrderDialog chartHref={paperPerpHref} key={m.name} open onClose={() => setOrdering(false)} markets={markets} balance={account.balance} act={act} initial={m} positions={account.positions} />}
    </div>
  );
}
