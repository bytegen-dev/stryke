"use client";

import { ExternalLink, TrendingUp } from "lucide-react";
import { useTranslations } from "next-intl";
import { useEffect, useState, type ReactNode } from "react";
import { Section } from "@/components/kit/kit";
import { Skeleton } from "@/components/ui/skeleton";
import { tradingViewUrl } from "@/lib/perps/tradingView.ts";

const link = "text-sm font-bold text-primary underline-offset-4 hover:underline";

/**
 * A token's chart from TradingView, which can be zoomed, dragged and drawn on. TradingView is asked for the token by its address; a token it does not list (a new one,
 * or one on a chain it doesn't cover) shows `fallback` instead, once that is known.
 */
export function TokenChart({ address, chain, pool, fallback }: { address: string; chain: string; /** The token's busiest pool, which TradingView is asked for when the token's own address finds nothing. */ pool?: string; fallback: ReactNode }) {
  const tk = useTranslations("token");
  const cm = useTranslations("common");
  const pp = useTranslations("perps");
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
      action={
        symbol ? (
          <a href={`https://www.tradingview.com/chart/?symbol=${encodeURIComponent(symbol)}`} target="_blank" rel="noopener noreferrer" className={`inline-flex items-center gap-1.5 ${link}`}>
            {cm("openTradingView")} <ExternalLink className="size-3.5" aria-hidden />
          </a>
        ) : undefined
      }
    >
      <div className="relative h-[28rem] w-full">
        {(!symbol || !loaded) && <Skeleton className="absolute inset-0 h-full w-full" role="status" aria-label={pp("loadingChart")} />}
        {symbol && <iframe key={`${symbol}-${theme}`} src={tradingViewUrl(symbol, theme)} title={tk("tvChartTitle")} loading="lazy" referrerPolicy="no-referrer" onLoad={() => setLoaded(true)} className="size-full border-0" />}
      </div>
    </Section>
  );
}
