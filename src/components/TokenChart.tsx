"use client";

import { TrendingUp } from "lucide-react";
import { useTranslations } from "next-intl";
import { useEffect, useState, type ReactNode } from "react";
import { CandleView } from "@/components/CandleView";
import { INTERVALS } from "@/lib/tokens/chart.ts";
import { Section } from "@/components/kit/kit";
import { ChartLoading } from "@/components/skeletons";
import type { Closed, Opened } from "@/lib/perps/tradeMarkers.ts";
import type { TradeLines } from "@/lib/tradeLines.ts";
import { tradingViewUrl } from "@/lib/perps/tradingView.ts";


export interface Fills {
  /** The trader's open positions in the token. */
  open: Opened[];
  /** Their finished trades in it. */
  closed: Closed[];
}

/**
 * A token's candlestick chart, which can be zoomed and dragged, with a square on the candle of each of the trader's own buys and sells. A token with no candles to draw (a new
 * one, or one on a chain the history doesn't cover) shows TradingView's chart instead, and then `fallback`.
 */
export function TokenChart({ address, chain, pool, price, supply, fills, lines, fallback, extra }: { address: string; chain: string; pool?: string; /** The token's price, which sets how many decimals the chart draws. */ price: number; /** How many coins the token has, for the switch to its market cap. */ supply?: number | null; fills: Fills; /** The latest trade's average entry and exit. */ lines?: TradeLines; fallback: ReactNode; extra?: ReactNode }) {
  const cm = useTranslations("common");
  const [failed, setFailed] = useState(false);
  if (failed) return <TokenEmbedChart address={address} chain={chain} pool={pool} fallback={fallback} extra={extra} />;
  return (
    <Section title={cm("price")} icon={TrendingUp} action={extra}>
      <CandleView choices={INTERVALS} first="15m" url={(r) => `/api/tokens/${address}/chart?range=${r}${chain === "solana" ? "" : `&chain=${chain}`}`} price={price} open={fills.open} closed={fills.closed} lines={lines} supply={supply} onFail={() => setFailed(true)} />
    </Section>
  );
}

/**
 * A token's chart from TradingView, which can be zoomed, dragged and drawn on. TradingView is asked for the token by its address; a token it does not list (a new one,
 * or one on a chain it doesn't cover) shows `fallback` instead, once that is known.
 */
function TokenEmbedChart({ address, chain, pool, fallback, extra }: { address: string; chain: string; /** The token's busiest pool, which TradingView is asked for when the token's own address finds nothing. */ pool?: string; fallback: ReactNode; /** A link shown at the right of the header. */ extra?: ReactNode }) {
  const tk = useTranslations("token");
  const cm = useTranslations("common");
  const [found, setFound] = useState<{ key: string; symbol: string | null } | null>(null);
  const [loaded, setLoaded] = useState(false);
  // The chart follows the app's light or dark theme (read once the page is in the browser).
  const [theme, setTheme] = useState<"light" | "dark">("dark");
  const key = `${chain}:${address}:${pool ?? ""}`;
  useEffect(() => {
    const id = setTimeout(() => setTheme(document.documentElement.dataset.theme === "light" ? "light" : "dark"), 0);
    return () => clearTimeout(id);
  }, []);
  useEffect(() => {
    let alive = true;
    void (async () => {
      try {
        const res = await fetch(`/api/tokens/tv?address=${encodeURIComponent(address)}&chain=${chain}${pool ? `&pool=${encodeURIComponent(pool)}` : ""}`);
        const j = (await res.json().catch(() => null)) as { symbol?: string | null } | null;
        if (alive) setFound({ key, symbol: res.ok ? (j?.symbol ?? null) : null });
      } catch {
        if (alive) setFound({ key, symbol: null });
      }
    })();
    return () => {
      alive = false;
    };
  }, [address, chain, pool, key]);

  const symbol = found?.key === key ? found.symbol : undefined;
  if (symbol === null) return <>{fallback}</>;
  return (
    <Section
      title={cm("price")}
      icon={TrendingUp}
      action={extra}
    >
      <div className="relative h-[28rem] w-full">
        {(!symbol || !loaded) && <ChartLoading className="absolute inset-0 h-full w-full" />}
        {symbol && <iframe key={`${symbol}-${theme}`} src={tradingViewUrl(symbol, theme)} title={tk("tvChartTitle")} loading="lazy" referrerPolicy="no-referrer" onLoad={() => setLoaded(true)} className="size-full border-0" />}
      </div>
    </Section>
  );
}
