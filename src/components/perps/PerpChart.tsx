"use client";

import { ExternalLink, TrendingUp } from "lucide-react";
import { useTranslations } from "next-intl";
import { useEffect, useState } from "react";
import { Section } from "@/components/kit/kit";
import { Skeleton } from "@/components/ui/skeleton";
import type { PerpMarket } from "@/lib/perps/markets.ts";
import { tradingViewSymbol, tradingViewUrl } from "@/lib/perps/tradingView.ts";

const link = "text-sm font-bold text-primary underline-offset-4 hover:underline";

/**
 * A perps market's chart: TradingView's, which can be zoomed, dragged and drawn on.
 */
export function PerpChart({ market }: { market: PerpMarket }) {
  const t = useTranslations("perps");
  const c = useTranslations("common");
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
        <a href={`https://www.tradingview.com/chart/?symbol=${encodeURIComponent(symbol)}`} target="_blank" rel="noopener noreferrer" className={`inline-flex items-center gap-1.5 ${link}`}>
          {c("openTradingView")} <ExternalLink className="size-3.5" aria-hidden />
        </a>
      }
    >
      <div className="relative h-[28rem] w-full">
        {!loaded && <Skeleton className="absolute inset-0 h-full w-full" role="status" aria-label={t("loadingChart")} />}
        <iframe key={`${symbol}-${theme}`} src={tradingViewUrl(symbol, theme)} title={t("chartTitle", { symbol: market.symbol })} loading="lazy" referrerPolicy="no-referrer" onLoad={() => setLoaded(true)} className="size-full border-0" />
      </div>
    </Section>
  );
}
