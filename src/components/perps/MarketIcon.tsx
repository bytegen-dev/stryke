"use client";

import { Coins } from "lucide-react";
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
export function MarketIcon({ market: rawMarket, symbol: rawSymbol, size }: { market: string; symbol: string; size: number }) {
  // A spot pair ("PURR/USDC") shows its first coin; an unnamed spot market ("@162") has no icon to find, so it gets a plain coin.
  const named = rawMarket.includes("/") ? rawMarket.split("/")[0] : rawMarket;
  // A market on the shared demo account carries its provider before a colon ("jup:SOL", "phx:SOL"); its icon is the coin's.
  const market = named.replace(/^(jup|phx):/, "");
  const symbol = rawSymbol.includes("/") ? rawSymbol.split("/")[0] : rawSymbol;
  const unnamed = market.startsWith("@");
  const [broken, setBroken] = useState(false);
  const crypto = !market.includes(":");
  const [has, setHas] = useState<boolean | null>(crypto && !unnamed ? null : false);
  useEffect(() => {
    if (!crypto || unnamed) return;
    let alive = true;
    void knownTokens().then((set) => alive && setHas(set.has(`Token${symbol.toUpperCase()}`)));
    return () => {
      alive = false;
    };
  }, [crypto, unnamed, symbol]);
  // eslint-disable-next-line @next/next/no-img-element -- Hyperliquid's own icon for the market, nothing for the image optimiser to do
  const hyperliquid = <img src={marketIcon(market)} alt="" width={size} height={size} referrerPolicy="no-referrer" onError={() => setBroken(true)} className="size-full object-cover" />;
  const plain = <Coins className="text-muted-foreground" style={{ width: size * 0.6, height: size * 0.6 }} strokeWidth={1.75} />;
  return (
    <span aria-hidden data-market-icon={named} className={`grid shrink-0 place-items-center overflow-hidden rounded-full ${has ? "bg-white/90" : "bg-background/60"}`} style={{ width: size, height: size }}>
      {unnamed || broken ? plain : has === null ? null : has ? <TokenIcon symbol={symbol} variant="branded" size={size} fallback={hyperliquid} /> : hyperliquid}
    </span>
  );
}

/**
 * A market's icon as a picture the P&L card can draw: the coin's icon already on the page, written out as an SVG data address. A market with no web3icons icon gets
 * Hyperliquid's, passed through this site (`/api/perps/icon`) so the card can still be saved.
 */
export function marketIconPicture(market: string): string {
  const svg = document.querySelector(`[data-market-icon="${CSS.escape(market)}"] svg`);
  if (!svg) return `/api/perps/icon?m=${encodeURIComponent(market)}`;
  const copy = svg.cloneNode(true) as SVGElement;
  copy.setAttribute("xmlns", "http://www.w3.org/2000/svg");
  return `data:image/svg+xml;charset=utf-8,${encodeURIComponent(new XMLSerializer().serializeToString(copy))}`;
}
