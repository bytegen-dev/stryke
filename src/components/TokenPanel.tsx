"use client";

import { HyperliquidIcon } from "@/components/BrandIcons";
import { AGENT_EVENT, analysisAsk } from "@/components/AgentChat";
import { BotIcon } from "@/components/kit/BotIcon";
import { WrapRow } from "@/components/kit/WrapRow";
import { ArrowLeft, ArrowLeftRight, Check, ChevronDown, Copy, ExternalLink, FlaskConical, Layers, Link2, Search, TrendingUp, Wallet } from "lucide-react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useTranslations } from "next-intl";
import { useCallback, useEffect, useState, type ReactNode } from "react";
import { LineChart, DOWN, UP } from "@/components/LineChart";
import { TokenChart } from "@/components/TokenChart";
import { PaperTokenChart } from "@/components/paper/PaperTokenChart";
import { useTradesFeed } from "@/components/OverviewExtras";
import { ScrollRow } from "@/components/kit/ScrollRow";
import { Pill, Section, StatTile } from "@/components/kit/kit";
import { ChartLoading, TokenSkeleton } from "@/components/skeletons";
import { PositionRows } from "@/components/PositionRows";
import { TokenLogo } from "@/components/TokenLogo";
import { WalletAvatar } from "@/components/kit/WalletAvatar";
import { Popover, PopoverContent, PopoverTrigger } from "@/components/ui/popover";
import { TradeDialog } from "@/components/TradeDialog";
import { PnlCardDialog, ShareButton } from "@/components/PnlCardDialog";
import { useMoney, useNativeUsd, useSettings } from "@/components/SettingsProvider";
import { positionCard, type PnlCardData } from "@/lib/pnlCard.ts";
import { useMe } from "@/components/useMe";
import { useTokenBriefs } from "@/components/useTokenBriefs";
import { useWatchData } from "@/components/useWatchData";
import { useAgo } from "@/components/useAgo";
import { compactCount, tokenFills } from "@/lib/fillRows.ts";
import { tradeLines } from "@/lib/tradeLines.ts";
import { entryPriceUsd } from "@/lib/watch/entry.ts";
import { shortMint } from "@/lib/format.ts";
import { paperPerpHref, paperTokenHref } from "@/lib/paper/link.ts";
import { matchPerpMarket } from "@/lib/perps/match.ts";
import type { PerpMarket } from "@/lib/perps/markets.ts";
import { isDemoChain } from "@/lib/paper/book.ts";
import { SafetyNotice } from "@/components/safety/Safety";
import { PaperTokenSection } from "@/components/paper/PaperTokenSection";
import { walletLabel } from "@/lib/watch/name.ts";
import { RANGES, type ChartPoint, type Range } from "@/lib/tokens/chart.ts";
import { fmtChange, fmtCompactUsd, fmtPrice } from "@/lib/tokens/format.ts";
import { evmVenues, venues } from "@/lib/tokens/venues.ts";
import { chainOf, tokenUrl, type ChainId } from "@/lib/chain/chains.ts";
import { ChainIcon } from "@/components/kit/ChainIcon";
import { Hint } from "@/components/Hint";
import { EvmTradeDialog } from "@/components/EvmTradeDialog";
import { useSigningWallet } from "@/components/SigningWalletProvider";
import type { TokenInfo } from "@/lib/tokens/info.ts";
import type { Side } from "@/lib/wallet/swap.ts";
import { cn } from "@/lib/utils";

type Load<T> = { state: "loading" } | { state: "ok"; value: T } | { state: "none"; message: string } | { state: "error"; message: string };

async function getJson<T>(url: string): Promise<Load<T>> {
  try {
    const res = await fetch(url, { cache: "no-store" });
    const j = (await res.json().catch(() => null)) as (T & { error?: string }) | null;
    if (res.ok && j) return { state: "ok", value: j };
    if (res.status === 404) return { state: "none", message: j?.error ?? "Not found." };
    return { state: "error", message: j?.error ?? "Couldn't load this right now." };
  } catch {
    return { state: "error", message: "Couldn't reach the server. Check your connection." };
  }
}

const toneOf = (n: number | null) => (n === null ? "muted" : n >= 0 ? "good" : "bad");

/** DexScreener's own chart for the token's deepest pool, embedded: candles, indicators and every timeframe, the same chart DexScreener shows. */
function DexChart({ pool, network = "solana", action }: { pool: string; network?: string; /** Shown at the right of the header. */ action?: ReactNode }) {
  const tk = useTranslations("token");
  const cm = useTranslations("common");
  const [loaded, setLoaded] = useState(false);
  // The chart follows the app's light or dark theme (read once the page is in the browser).
  const [theme, setTheme] = useState("dark");
  useEffect(() => {
    const id = setTimeout(() => setTheme(document.documentElement.dataset.theme === "light" ? "light" : "dark"), 0);
    return () => clearTimeout(id);
  }, []);
  const src = `https://dexscreener.com/${network}/${encodeURIComponent(pool)}?embed=1&loadChartSettings=0&trades=0&tabs=0&info=0&chartLeftToolbar=0&chartTheme=${theme}&theme=${theme}&chartStyle=1&chartType=usd&interval=15`;
  return (
    <Section title={cm("price")} icon={TrendingUp} action={action}>
      <div className="relative h-[28rem] w-full">
        {!loaded && <ChartLoading className="absolute inset-0 h-full w-full" />}
        <iframe key={theme} src={src} title={tk("dexChartTitle")} loading="lazy" referrerPolicy="no-referrer" onLoad={() => setLoaded(true)} className="size-full border-0" />
      </div>
    </Section>
  );
}

/** The chart for a range, with its tabs. `src` is the chart's address without the range (a token's, or a perps market's). */
export function PriceChart({ src, symbol, empty }: { src: string; symbol: string; /** What an empty range says after "No price history yet". */ empty?: string }) {
  const tk = useTranslations("token");
  const cm = useTranslations("common");
  const [range, setRange] = useState<Range>("1D");
  const [chart, setChart] = useState<Load<{ points: ChartPoint[]; change: number | null }>>({ state: "loading" });

  useEffect(() => {
    let alive = true;
    void getJson<{ points: ChartPoint[]; change: number | null }>(`${src}?range=${range}`).then((r) => alive && setChart(r));
    return () => {
      alive = false;
    };
  }, [src, range]);

  const pick = (r: Range) => {
    setChart({ state: "loading" });
    setRange(r);
  };
  const points = chart.state === "ok" ? chart.value.points : [];
  const change = chart.state === "ok" ? chart.value.change : null;

  return (
    <Section title={cm("price")} icon={TrendingUp} action={change !== null ? <Pill tone={toneOf(change)}>{tk("changeOver", { change: fmtChange(change), range })}</Pill> : undefined}>
      <div className="flex flex-col gap-3 p-4">
        <div role="tablist" aria-label={tk("chartRange")} className="flex items-center gap-1">
          {RANGES.map((r) => (
            <button key={r} type="button" role="tab" aria-selected={r === range} onClick={() => pick(r)} className={cn("h-8 px-3 text-xs font-bold transition-colors", r === range ? "bg-primary text-primary-foreground" : "text-muted-foreground hover:text-foreground")}>
              {r}
            </button>
          ))}
        </div>
        {chart.state === "loading" && <ChartLoading className="h-72 w-full" />}
        {chart.state === "ok" && points.length < 2 && <p className="grid h-72 place-items-center text-center text-sm text-muted-foreground">{tk("noHistory", { range })} {empty ?? tk("emptyNew")}</p>}
        {chart.state === "ok" && points.length >= 2 && (
          <LineChart series={[{ key: "price", label: symbol || cm("price"), points, area: true, color: (change ?? 0) >= 0 ? UP : DOWN }]} yFormat={fmtPrice} zeroBaseline={false} withClock={range === "1D" || range === "7D"} height={288} ariaLabel={tk("priceAria", { symbol: symbol || tk("tokenWord"), range })} />
        )}
        {(chart.state === "error" || chart.state === "none") && (
          <p role="alert" className="grid h-72 place-items-center text-center text-sm text-muted-foreground">
            {chart.message}
          </p>
        )}
      </div>
    </Section>
  );
}

/**
 * A token's page: who it is and what it costs, its chart, the numbers behind it, where it is traded, what you hold of it, and a way to trade it. In `paper` mode it is the
 * token's paper trading page: the same, but with no "Trade on" (nothing real is traded) and a paper position whose Buy and Sell open the paper trade dialog.
 */
export function TokenPanel({ mint, paper = false, chain = "solana" }: { mint: string; paper?: boolean; chain?: ChainId }) {
  const nav = useTranslations("nav");
  const ago = useAgo();
  const tk = useTranslations("token");
  const cm = useTranslations("common");
  const pf = useTranslations("perps");
  const money = useMoney();
  const onSolana = chain === "solana";
  const c = chainOf(chain);
  /** The token's details on its chain: Solana's need no chain named. */
  const infoUrl = `/api/tokens/${mint}${onSolana ? "" : `?chain=${chain}`}`;
  const me = useMe();
  const router = useRouter();
  const [info, setInfo] = useState<Load<TokenInfo>>({ state: "loading" });
  const [copied, setCopied] = useState(false);
  /** The buy or sell dialog, when it is open: which side it starts on. */
  const [swap, setSwap] = useState<Side | null>(null);
  /** The wallet chosen in "Your position", when the person has picked one. */
  const [walletId, setWalletId] = useState<string | null>(null);
  const [picking, setPicking] = useState(false);
  // The token's own metadata (and its other picture addresses) back up the picture the market data has, or fills it in when that has none.
  const brief = useTokenBriefs([mint], chain)[mint];
  const nativeUsd = useNativeUsd();
  const { evmWallets } = useSigningWallet();
  const { settings } = useSettings();
  const [card, setCard] = useState<PnlCardData | null>(null);
  const { data, now } = useWatchData(Boolean(me));
  // The finished trades, for the squares on the chart (the demo page reads its own).
  const [trades] = useTradesFeed(Boolean(me) && !paper);
  const [tries, setTries] = useState(0);
  // Hyperliquid's perps markets, read once, to tell whether this token has one.
  const [perps, setPerps] = useState<PerpMarket[] | null>(null);
  useEffect(() => {
    let alive = true;
    fetch("/api/perps/markets")
      .then((r) => (r.ok ? r.json() : null))
      .then((j: { markets?: PerpMarket[] } | null) => alive && setPerps(j?.markets ?? null))
      .catch(() => {});
    return () => {
      alive = false;
    };
  }, []);

  const load = useCallback(() => {
    setInfo({ state: "loading" });
    setTries((t) => t + 1);
  }, []);

  useEffect(() => {
    let alive = true;
    void getJson<{ info: TokenInfo }>(infoUrl).then((r) => alive && setInfo(r.state === "ok" ? { state: "ok", value: r.value.info } : r));
    // The price moves, so the details are read again every half minute while the page is in view.
    const timer = setInterval(() => document.visibilityState === "visible" && void getJson<{ info: TokenInfo }>(infoUrl).then((r) => alive && r.state === "ok" && setInfo({ state: "ok", value: r.value.info })), 10_000);
    return () => {
      alive = false;
      clearInterval(timer);
    };
  }, [infoUrl, tries]);

  const back = (
    <button type="button" onClick={() => router.back()} className="group inline-flex w-fit items-center gap-2 text-sm text-muted-foreground transition-colors hover:text-foreground">
      <ArrowLeft className="size-4 transition-transform duration-200 ease-out group-hover:-translate-x-1 group-focus-visible:-translate-x-1" aria-hidden /> {cm("back")}
    </button>
  );

  if (info.state === "loading")
    return (
      <div className="flex flex-col gap-6">
        {back}
        <TokenSkeleton />
      </div>
    );

  if (info.state !== "ok")
    return (
      <div className="flex flex-col gap-6">
        {back}
        <Section title={info.state === "none" ? tk("noTrading") : tk("cantLoad")} icon={Search}>
          <div className="flex flex-col items-start gap-3 p-4">
            <p className="text-sm leading-relaxed text-muted-foreground">{info.state === "none" ? tk("noPool") : info.message}</p>
            <p className="break-all text-xs text-muted-foreground">{mint}</p>
            {info.state === "error" && (
              <button type="button" onClick={load} className="cut-btn cut-btn-solid inline-flex h-10 items-center px-5 text-sm font-bold">
                {cm("tryAgain")}
              </button>
            )}
          </div>
        </Section>
      </div>
    );

  const t = info.value;
  const perp = matchPerpMarket(perps, t.symbol, t.priceUsd);
  // The wallets the person watches on this token's chain: the one chosen, else the first that holds this token, else the first.
  const same = (a: string) => (onSolana ? a === mint : a.toLowerCase() === mint.toLowerCase());
  const solWallets = (data?.watches ?? []).filter((w) => w.chain === chain);
  const chosen = solWallets.find((w) => w.id === walletId) ?? solWallets.find((w) => w.view.some((p) => same(p.mint))) ?? solWallets[0] ?? null;
  // What a held position is worth follows this page's own price, which is read again every 30 seconds, rather than the price from the wallet's last sync.
  const heldHere = (chosen?.view ?? []).filter((p) => same(p.mint)).map((p) => {
    const base = { ...p, unit: chosen!.unit, chain: chosen!.chain };
    const rate = nativeUsd(chosen!.unit);
    if (!t.priceUsd || t.priceUsd <= 0 || !rate || rate <= 0 || p.tokens <= 0) return base;
    const value = (p.tokens * t.priceUsd) / rate;
    return { ...base, value, gainPct: !p.free && p.cost > 0 ? ((value - p.cost) / p.cost) * 100 : p.gainPct };
  });
  // On an EVM chain the wallet that trades is the one chosen there, else the person's first Privy EVM wallet: an EVM address is the same on every EVM chain.
  const evmTrader = chosen?.wallet ?? evmWallets[0];
  const shareCard = heldHere[0] ? positionCard(heldHere[0], { symbol: t.symbol, name: t.name, logo: t.logo ?? brief?.logo }, { paper: false, hide: settings.hideBalances }) : null;
  const trade = onSolana ? venues(mint, t.topPool?.address) : evmVenues(chain, mint);
  const explorer = tokenUrl(c, mint);
  const ask = (
    <button type="button" onClick={() => window.dispatchEvent(new CustomEvent(AGENT_EVENT, { detail: { ask: analysisAsk(t.symbol, mint) } }))} className="bot-hover inline-flex items-center gap-1.5 whitespace-nowrap text-sm font-bold text-foreground underline-offset-4 transition-colors hover:text-primary hover:underline focus-visible:text-primary focus-visible:underline">
      <BotIcon className="size-4 shrink-0" /> {tk("askCotrader")}
    </button>
  );
  const links = [...t.links, ...(t.topPool?.url ? [{ label: "DexScreener", url: t.topPool.url }] : [])];

  return (
    <div className="flex flex-col gap-6">
      {back}

      <WrapRow
        main={
          <>
        <SafetyNotice mint={mint} chain={chain} showClear />
        <div className="flex min-w-0 items-center gap-4">
          <TokenLogo from={[t.logo, brief]} mint={t.mint} size={56} />
          <div className="flex min-w-0 flex-col gap-1">
            <div className="flex min-w-0 flex-wrap items-center gap-x-3 gap-y-1">
              <h1 className="truncate font-heading text-2xl font-medium tracking-tight sm:text-3xl">{t.name}</h1>
              {paper && (
                <span className="inline-flex h-6 shrink-0 items-center gap-1.5 border border-primary/40 bg-primary/10 px-2 text-xs font-bold text-primary">
                  <FlaskConical className="size-3.5" aria-hidden /> {nav("demo")}
                </span>
              )}
            </div>
            <div className="flex flex-wrap items-center gap-2 text-sm text-muted-foreground">
              <span className="font-bold text-foreground">{t.symbol}</span>
              <button
                type="button"
                onClick={() => void navigator.clipboard?.writeText(mint).then(() => (setCopied(true), setTimeout(() => setCopied(false), 1500)))}
                aria-label={tk("copyAddress")}
                title={mint}
                className="inline-flex items-center gap-1 text-xs transition-colors hover:text-primary"
              >
                {shortMint(mint)} {copied ? <Check className="size-3.5 text-primary" aria-hidden /> : <Copy className="size-3.5" aria-hidden />}
              </button>
              {/* The token's chain, as its mark: opens the token on that chain's explorer. */}
              {explorer && (
                <Hint text={tk("seeOn", { host: new URL(explorer).hostname.replace(/^www\./, "") })} oneLine>
                  <a href={explorer} target="_blank" rel="noopener noreferrer" aria-label={tk("openExplorer", { symbol: t.symbol, chain: c.label })} className="inline-flex items-center opacity-80 transition-opacity hover:opacity-100">
                    <ChainIcon chain={chain} className="size-4" />
                  </a>
                </Hint>
              )}
              {/* Where it trades with leverage: Hyperliquid's mark and the most leverage it allows, linking to its perps market. */}
              {perp && (
                <Hint text={tk("viewInPerps")} oneLine>
                  <Link href={paper ? paperPerpHref(perp.name) : `/perps?market=${encodeURIComponent(perp.name)}`} aria-label={tk("viewInPerps")} className="group inline-flex items-center gap-1 text-xs font-bold tabular-nums transition-colors hover:text-primary">
                    <HyperliquidIcon className="size-4 shrink-0 motion-safe:group-hover:animate-pulse motion-safe:group-focus-visible:animate-pulse" /> {perp.maxLeverage}x
                  </Link>
                </Hint>
              )}
            </div>
          </div>
        </div>
          </>
        }
        aside={(wrapped) => (
          <div className={cn("flex flex-col gap-1", wrapped ? "items-start" : "items-end")}>
          <span className="font-heading text-3xl font-bold tabular-nums">{fmtPrice(t.priceUsd)}</span>
          <Pill tone={toneOf(t.change.h24)}>{tk("changeToday", { change: fmtChange(t.change.h24) })}</Pill>
          </div>
        )}
      />

      {!paper && swap && onSolana && <TradeDialog key={`${swap}-${chosen?.wallet ?? ""}`} open onClose={() => setSwap(null)} onDone={() => undefined} token={{ mint: t.mint, symbol: t.symbol, name: t.name, wallet: chosen?.wallet }} startSide={swap} solUsd={nativeUsd("SOL")} />}
      {!paper && swap && !onSolana && <EvmTradeDialog key={`${swap}-${evmTrader ?? ""}`} open onClose={() => setSwap(null)} onDone={() => undefined} token={{ mint: t.mint, symbol: t.symbol, name: t.name, wallet: evmTrader }} chain={chain} startSide={swap} nativeUsd={nativeUsd(c.native.symbol)} />}

      {(() => {
        const fallback = t.topPool ? <DexChart pool={t.topPool.address} network={c.dexScreener ?? "solana"} action={ask} /> : onSolana ? <PriceChart src={`/api/tokens/${mint}/chart`} symbol={t.symbol} /> : null;
        const chartProps = { address: mint, chain, pool: t.topPool?.address, price: t.priceUsd ?? 0, supply: t.marketCap && t.priceUsd && t.marketCap > 0 && t.priceUsd > 0 ? t.marketCap / t.priceUsd : null, extra: ask, fallback };
        if (paper) return <PaperTokenChart key={`${chain}:${mint}`} {...chartProps} />;
        // The squares: each open position's first buy and each finished trade's first buy and closing sell, on the wallets watched on this chain (tokens that arrived free are no buy).
        const fills = tokenFills(
          solWallets.flatMap((w) => w.view.filter((p) => same(p.mint) && !p.free).map((p) => ({ openedAt: p.openedAt, cost: p.cost, tokens: p.tokens, unit: w.unit }))),
          trades && trades !== "failed" ? trades.closed.filter((x) => x.chain === chain && same(x.mint) && x.invested > 0) : [],
          (w) => pf(w),
          money,
          compactCount,
        );
        // The latest trade's average entry in dollars: a live wallet counts in its own coin, so only an open position has one (at the coin's price now, as the Trades table does), and nothing of a finished trade does.
        const lines = tradeLines(
          solWallets.flatMap((w) => w.view.filter((p) => same(p.mint) && !p.free).map((p) => ({ entry: entryPriceUsd(p.cost, p.tokens, nativeUsd(w.unit)), weight: p.tokens }))),
          [],
        );
        return <TokenChart key={`${chain}:${mint}`} {...chartProps} fills={fills} lines={lines} />;
      })()}

      <dl className="grid auto-rows-fr grid-cols-2 gap-3 lg:grid-cols-4">
        <StatTile icon={Layers} label={tk("marketCap")} value={fmtCompactUsd(t.marketCap)} hint={t.fdv ? tk("fdv", { value: fmtCompactUsd(t.fdv) }) : undefined} />
        <StatTile icon={Wallet} label={tk("liquidity")} value={fmtCompactUsd(t.liquidityUsd)} hint={tk("pools", { count: t.pools })} />
        <StatTile icon={TrendingUp} label={tk("vol24")} value={fmtCompactUsd(t.volume24h)} />
        <StatTile icon={Link2} label={tk("created")} value={t.createdAt ? ago.span(Math.floor(t.createdAt / 1000), now) : tk("na")} hint={t.createdAt ? tk("sinceFirstPool") : undefined} />
      </dl>

      <Section title={tk("moves")} icon={TrendingUp}>
        <dl className="grid grid-cols-2 divide-x divide-y divide-border/60 sm:grid-cols-4 sm:divide-y-0">
          {([[tk("m5"), t.change.m5], [tk("h1"), t.change.h1], [tk("h6"), t.change.h6], [tk("h24"), t.change.h24]] as const).map(([label, v]) => (
            <div key={label} className="flex flex-col gap-1 px-4 py-3.5">
              <dt className="text-xs text-muted-foreground">{label}</dt>
              <dd className={cn("font-heading text-xl font-bold tabular-nums", v === null || v === 0 ? "text-muted-foreground" : v > 0 ? "text-primary" : "text-destructive")}>{fmtChange(v)}</dd>
            </div>
          ))}
        </dl>
      </Section>

      <PnlCardDialog card={card} onClose={() => setCard(null)} />
      {me && paper && <PaperTokenSection token={{ mint: t.mint, symbol: t.symbol, name: t.name, logo: t.logo }} now={now} chain={chain} />}

      {me && !paper && (
        <Section
          title={tk("yourPosition")}
          icon={Wallet}
          action={
            <div className="flex items-center gap-2">
            {solWallets.length > 0 && chosen ? (
              <Popover open={picking} onOpenChange={setPicking}>
                <PopoverTrigger asChild>
                  <button type="button" aria-label={tk("chooseWallet")} className="inline-flex h-8 max-w-[14rem] items-center gap-2 border border-border px-2.5 text-sm font-bold transition-colors hover:border-primary/50 aria-expanded:border-primary/50">
                    <WalletAvatar address={chosen.wallet} size={18} /> <span className="truncate">{walletLabel(chosen)}</span> <ChevronDown className="size-4 shrink-0 text-muted-foreground" aria-hidden />
                  </button>
                </PopoverTrigger>
                <PopoverContent align="end" className="w-60 gap-0 rounded-none border border-border bg-card p-1 shadow-none ring-0">
                  {solWallets.map((w) => (
                    <button key={w.id} type="button" onClick={() => { setWalletId(w.id); setPicking(false); }} aria-pressed={w.id === chosen.id} className={cn("flex h-10 w-full items-center gap-2 px-3 text-left text-sm transition-colors hover:bg-secondary", w.id === chosen.id && "bg-secondary")}>
                      <WalletAvatar address={w.wallet} size={20} />
                      <span className="min-w-0 flex-1 truncate font-bold">{walletLabel(w)}</span>
                      {w.id === chosen.id && <Check className="size-4 shrink-0 text-primary" aria-hidden />}
                    </button>
                  ))}
                </PopoverContent>
              </Popover>
            ) : null}
            {heldHere.length > 0 && <ShareButton onClick={() => setCard(shareCard)} disabled={!shareCard} />}
            </div>
          }
        >
          <div className="px-4">
            {heldHere.length > 0 ? <PositionRows positions={heldHere} now={now} /> : <p className="py-4 text-sm text-muted-foreground">{chosen ? tk("walletHoldsNone", { wallet: walletLabel(chosen), symbol: t.symbol }) : tk("youHoldNone", { symbol: t.symbol })}</p>}
          </div>
          {/* Buying and selling are done from the wallet the person connects to sign, and approved there: nothing moves without their signature. */}
          <div className="flex items-center justify-end gap-2 border-t border-border px-4 py-3">
            {/* Practice instead: this token on the demo screen. Nothing opens by itself there; the person chooses Buy or Sell. */}
            {onSolana || isDemoChain(chain) ? (
              <Link href={paperTokenHref(t.mint, undefined, chain)} className="mr-auto inline-flex h-9 items-center gap-2 border border-border px-3 text-sm font-bold transition-colors hover:border-primary/50">
                <FlaskConical className="size-4 text-primary" aria-hidden /> {tk("demoTrade")}
              </Link>
            ) : (
              <span className="mr-auto inline-flex items-center gap-2 text-xs text-muted-foreground"><ChainIcon chain={chain} className="size-4" /> {c.label}</span>
            )}
            {onSolana || c.kyber ? (
              <>
                <button type="button" onClick={() => setSwap("buy")} className="inline-flex h-9 items-center border border-primary bg-primary px-5 text-sm font-bold text-primary-foreground transition-opacity hover:opacity-90">
                  {cm("buy")}
                </button>
                <button type="button" onClick={() => setSwap("sell")} className="inline-flex h-9 items-center border border-destructive bg-destructive/10 px-5 text-sm font-bold text-destructive transition-colors hover:bg-destructive hover:text-white">
                  {cm("sell")}
                </button>
              </>
            ) : (
              <span className="text-xs text-muted-foreground">{tk("notOnChain", { chain: c.label })}</span>
            )}
          </div>
        </Section>
      )}

      {/* The bubble map (components/BubbleMap) is off until InsightX allows this site to frame it. */}

      <div className={cn("grid grid-cols-[minmax(0,1fr)] gap-6", !paper && trade.length > 0 && "lg:grid-cols-2")}>
        {!paper && trade.length > 0 && (
        <Section title={tk("tradeOn")} icon={ArrowLeftRight} className="h-full min-w-0">
          <ScrollRow label={tk("whereToTrade")} hoverScroll className="flex-1 p-4">
            {trade.map((v) => (
              <a key={v.label} href={v.url} target="_blank" rel="noopener noreferrer" className="inline-flex h-9 items-center gap-2 border border-border pl-1.5 pr-2.5 text-sm font-bold transition-colors hover:border-primary hover:text-primary">
                {/* eslint-disable-next-line @next/next/no-img-element -- a small fixed icon from /public, nothing for the image optimiser to do */}
                <img src={v.logo} alt="" width={24} height={24} className="size-6 shrink-0 rounded-full border border-border object-cover" />
                {v.label}
                <ExternalLink className="size-3.5 opacity-60" aria-hidden />
                <span className="sr-only">{tk("newTab")}</span>
              </a>
            ))}
          </ScrollRow>
        </Section>
        )}

        <Section title={tk("links")} icon={ExternalLink} className="h-full min-w-0">
          <ScrollRow label={tk("links")} hoverScroll className="flex-1 p-4">
            {links.map((l) => (
              <a key={l.label} href={l.url} target="_blank" rel="noopener noreferrer" className="inline-flex h-9 items-center gap-2 border border-border px-3 text-sm font-bold transition-colors hover:border-primary hover:text-primary">
                {l.label} <ExternalLink className="size-3.5 opacity-60" aria-hidden />
                <span className="sr-only">{tk("newTab")}</span>
              </a>
            ))}
          </ScrollRow>
        </Section>
      </div>
    </div>
  );
}
