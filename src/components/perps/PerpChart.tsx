"use client";

import { TrendingUp } from "lucide-react";
import { useTranslations } from "next-intl";
import { useState } from "react";
import { AGENT_EVENT } from "@/components/AgentChat";
import { BotIcon } from "@/components/kit/BotIcon";
import { CandleView, useChartTheme } from "@/components/CandleView";
import { Section } from "@/components/kit/kit";
import { ChartLoading } from "@/components/skeletons";
import { fmtSize } from "@/components/perps/PerpOrderDialog";
import { useMoney } from "@/components/SettingsProvider";
import { perpFills } from "@/lib/fillRows.ts";
import { tradeLines } from "@/lib/tradeLines.ts";
import type { PerpMarket } from "@/lib/perps/markets.ts";
import { type ClosedPerp, liquidationPx, type PerpPosition } from "@/lib/perps/paper.ts";
import { tradingViewSymbol, tradingViewUrl } from "@/lib/perps/tradingView.ts";
import { bareName } from "@/lib/perps/venueNames.ts";

/**
 * A perps market's candlestick chart from Hyperliquid's candles, which can be zoomed and dragged, with a square on the candle of each of the trader's own buys (green, under it)
 * and sells (red, over it). When the candles can't be read it falls back to TradingView's embedded chart (which takes nothing from us).
 */
export function PerpChart({ market, open, closed }: { market: PerpMarket; /** The trader's open positions on this market. */ open: PerpPosition[]; /** Their finished trades on it. */ closed: ClosedPerp[] }) {
  const t = useTranslations("perps");
  const c = useTranslations("common");
  const tk = useTranslations("token");
  const theme = useChartTheme();
  const money = useMoney();
  const fills = perpFills(open, closed, (w) => t(w), money, fmtSize);
  // The latest trade's average entry (and, once it is closed, exit): a position being open now makes it the latest, so the finished trades before it are no longer drawn.
  const base = tradeLines(open.map((p) => ({ entry: p.entryPx })), closed.map((x) => ({ closedAt: x.closedAt, entry: x.entryPx, exit: x.exitPx })));
  // Where an open position would be liquidated: drawn only while it is open.
  const lines = { ...base, liq: open.length > 0 ? liquidationPx(open[0]) : null };
  const [failed, setFailed] = useState(false);
  const [loaded, setLoaded] = useState(false);

  const symbol = tradingViewSymbol(market);
  return (
    <Section
      title={c("price")}
      icon={TrendingUp}
      action={
        <button type="button" onClick={() => window.dispatchEvent(new CustomEvent(AGENT_EVENT, { detail: { ask: `Look at the ${market.symbol} perps market for me: how the price has moved, what funding and open interest say, how my position is doing if I hold one, and what is worth watching.` } }))} className="bot-hover inline-flex items-center gap-1.5 whitespace-nowrap text-sm font-bold text-foreground underline-offset-4 transition-colors hover:text-primary hover:underline focus-visible:text-primary focus-visible:underline">
          <BotIcon className="size-4 shrink-0" /> {tk("askCotrader")}
        </button>
      }
    >
      {failed ? (
        <div className="relative h-[28rem] w-full">
          {!loaded && <ChartLoading className="absolute inset-0 h-full w-full" />}
          <iframe key={`${symbol}-${theme}`} src={tradingViewUrl(symbol, theme)} title={t("chartTitle", { symbol: market.symbol })} loading="lazy" referrerPolicy="no-referrer" onLoad={() => setLoaded(true)} className="size-full border-0" />
        </div>
      ) : (
        <CandleView url={(r) => `/api/perps/markets/${encodeURIComponent(bareName(market.name))}/chart?range=${r}`} price={market.markPx} open={fills.open} closed={fills.closed} lines={lines} onFail={() => setFailed(true)} />
      )}
    </Section>
  );
}
