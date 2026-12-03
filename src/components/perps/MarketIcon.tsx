"use client";

import { TokenIcon } from "@web3icons/react/dynamic";
import { useEffect, useState } from "react";
import { marketIcon } from "@/lib/perps/markets.ts";

/** The names of the token icons web3icons has ("TokenBTC"), read once for the whole page. */
let known: Promise<Set<string>> | null = null;
const knownTokens = () => (known ??= import("@web3icons/react/dynamicIconImports").then((m) => new Set(Object.keys(m.default).filter((k) => k.startsWith("Token")))).catch(() => new Set<string>()));

/**
 * A perps market's icon, in a circle. A crypto market uses the coin's own icon from web3icons, the library the app's chain and coin icons come from; a market it has no
 * icon for, and every market on another exchange (stocks such as "xyz:TSLA", whose tickers can clash with a coin's), uses the icon Hyperliquid's own app shows. Until it
 * is known which, the circle stays empty, so nothing swaps in front of the person.
 */
export function MarketIcon({ market, symbol, size }: { market: string; symbol: string; size: number }) {
  const crypto = !market.includes(":");
  const [has, setHas] = useState<boolean | null>(crypto ? null : false);
  useEffect(() => {
    if (!crypto) return;
    let alive = true;
    void knownTokens().then((set) => alive && setHas(set.has(`Token${symbol.toUpperCase()}`)));
    return () => {
      alive = false;
    };
  }, [crypto, symbol]);
  // eslint-disable-next-line @next/next/no-img-element -- Hyperliquid's own icon for the market, nothing for the image optimiser to do
  const hyperliquid = <img src={marketIcon(market)} alt="" width={size} height={size} referrerPolicy="no-referrer" className="size-full object-cover" />;
  return (
    <span aria-hidden className="grid shrink-0 place-items-center overflow-hidden rounded-full bg-background/60" style={{ width: size, height: size }}>
      {has === null ? null : has ? <TokenIcon symbol={symbol} variant="branded" size={size} fallback={hyperliquid} /> : hyperliquid}
    </span>
  );
}
