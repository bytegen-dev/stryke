"use client";

import { TrendingUp } from "lucide-react";
import { useTranslations } from "next-intl";
import { useEffect, useState } from "react";
import { AGENT_EVENT } from "@/components/AgentChat";
import { BotIcon } from "@/components/kit/BotIcon";
import { Section } from "@/components/kit/kit";
import { Skeleton } from "@/components/ui/skeleton";
import type { PerpMarket } from "@/lib/perps/markets.ts";
import { tradingViewSymbol, tradingViewUrl } from "@/lib/perps/tradingView.ts";

/**
 * A perps market's chart: TradingView's, which can be zoomed, dragged and drawn on.
 */
export function PerpChart({ market }: { market: PerpMarket }) {
  const t = useTranslations("perps");
  const c = useTranslations("common");
  const tk = useTranslations("token");
  const [loaded, setLoaded] = useState(false);
  // The chart follows the app's light or dark theme (read once the page is in the browser).
  const [theme, setTheme] = useState<"light" | "dark">("dark");
  useEffect(() => {
    const id = setTimeout(() => setTheme(document.documentElement.dataset.theme === "light" ? "light" : "dark"), 0);
    return () => clearTimeout(id);
  }, []);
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
      <div className="relative h-[28rem] w-full">
        {!loaded && <Skeleton className="absolute inset-0 h-full w-full" role="status" aria-label={t("loadingChart")} />}
        <iframe key={`${symbol}-${theme}`} src={tradingViewUrl(symbol, theme)} title={t("chartTitle", { symbol: market.symbol })} loading="lazy" referrerPolicy="no-referrer" onLoad={() => setLoaded(true)} className="size-full border-0" />
      </div>
    </Section>
  );
}
