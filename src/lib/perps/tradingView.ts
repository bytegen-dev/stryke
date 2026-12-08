/** TradingView's name for a Hyperliquid market, for its chart. Crypto is read from Binance's perpetuals (the same coins, near the same price); the stocks and commodities on the xyz exchange from the market they trade in. */
const COMMODITIES: Record<string, string> = { GOLD: "TVC:GOLD", SILVER: "TVC:SILVER", OIL: "TVC:USOIL", CL: "TVC:USOIL", COPPER: "COMEX:HG1!", NATGAS: "TVC:NATGAS", PLATINUM: "TVC:PLATINUM" };

export function tradingViewSymbol(market: { symbol: string; dex: string }): string {
  const sym = market.symbol.toUpperCase();
  if (market.dex === "" || market.dex === "jupiter" || market.dex === "phoenix") {
    // Hyperliquid writes a coin quoted in thousands with a k (kPEPE); Binance with 1000.
    const base = /^K[A-Z]{2,}$/.test(market.symbol.toUpperCase()) && market.symbol.startsWith("k") ? `1000${sym.slice(1)}` : sym;
    return `BINANCE:${base}USDT.P`;
  }
  return COMMODITIES[sym] ?? sym;
}

/** The address of TradingView's embeddable chart for a symbol. `theme` is the app's light or dark. */
export function tradingViewUrl(symbol: string, theme: "light" | "dark"): string {
  const q = new URLSearchParams({
    symbol,
    interval: "60",
    theme,
    style: "1",
    timezone: "Etc/UTC",
    locale: "en",
    hideideas: "1",
    symboledit: "0",
    saveimage: "0",
    withdateranges: "1",
  });
  return `https://s.tradingview.com/widgetembed/?${q.toString()}`;
}
