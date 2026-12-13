import type { NativeSymbol } from "./chain/chains.ts";
import { money, type Unit } from "./cotrader/rules.ts";

/** The code for "show amounts in the watch's own coin" (SOL, ETH, BNB), rather than a currency. */
export const NATIVE = "NATIVE";

/**
 * What is needed to show a chain amount in another currency: the dollar price of each chain's own coin (SOL, ETH, BNB), and units of each fiat currency per US dollar.
 */
export interface Rates {
  /** Dollars per one of the chain's own coin, by symbol. A coin whose price is not known yet is missing. */
  native: Partial<Record<NativeSymbol, number>>;
  /** Units of the currency per one US dollar, by code. */
  perUsd: Record<string, number>;
}

export const HIDDEN = "••••";

/** The dollar worth of an amount, or null when it is of a coin whose price is not known yet. Dollars need no price. */
export function usdWorth(amount: number, unit: Unit, rates: Rates | null): number | null {
  if (unit === "USD") return amount;
  const price = rates?.native[unit];
  return typeof price === "number" && price > 0 ? amount * price : null;
}

/**
 * Shows an amount of a chain's money the way the viewer chose. In "NATIVE" it stays in that coin (SOL, ETH, BNB). A fiat currency is the amount's dollar worth times that
 * currency's rate; when the rates are not known yet it falls back to the coin rather than showing a wrong number. `hide` shows dots instead of any amount.
 */
export function showMoney(amount: number, o: { unit: Unit; currency: string; rates: Rates | null; hide?: boolean; /** Short form for a large amount ("$14.6K"). */ compact?: boolean }): string {
  if (o.hide) return HIDDEN;
  if (o.currency === NATIVE) return money(amount, o.unit);
  const usd = usdWorth(amount, o.unit, o.rates);
  const perUsd = o.currency === "USD" ? 1 : o.rates?.perUsd[o.currency];
  if (usd === null || !perUsd || !(perUsd > 0)) return money(amount, o.unit);
  const value = usd * perUsd;
  const abs = Math.abs(value);
  if (o.compact && abs >= 1000) return new Intl.NumberFormat("en-US", { style: "currency", currency: o.currency, currencyDisplay: "narrowSymbol", notation: "compact", minimumFractionDigits: 0, maximumFractionDigits: 1 }).format(value);
  // Small amounts keep their cents (or more for a currency worth little per unit); large ones drop them.
  const digits = abs >= 1000 ? 0 : abs >= 1 ? 2 : abs >= 0.01 ? 3 : 4;
  try {
    // A currency with no minor unit (yen, won, dong, ...) is shown whole; the others keep their cents, and small amounts get more digits so they do not show as zero.
    const natural = new Intl.NumberFormat("en-US", { style: "currency", currency: o.currency }).resolvedOptions().minimumFractionDigits ?? 2;
    return new Intl.NumberFormat("en-US", { style: "currency", currency: o.currency, currencyDisplay: "narrowSymbol", minimumFractionDigits: natural === 0 ? 0 : Math.min(digits, natural), maximumFractionDigits: natural === 0 ? 0 : Math.max(digits, natural) }).format(value);
  } catch {
    return money(amount, o.unit);
  }
}

export interface Figure {
  /** The big figure. */
  main: string;
  /** The small line under it, or null when there is none to show. */
  sub: string | null;
}

/**
 * One figure the way the viewer chose: the big one in their main currency and, under it, the same amount in their second one. The small line never has a sign (the big
 * figure already says gain or loss), it is marked "≈" when it is a converted currency, and it is left out when it would repeat the big figure, when there is none chosen,
 * when balances are hidden, when the amount is not of a coin whose price is known so it cannot be converted, or when the amount is already in dollars and the second line
 * would be the chain's own coin (which a dollar amount is not in).
 */
export function showFigure(amount: number, o: { unit: Unit; currency: string; second: string; rates: Rates | null; hide?: boolean }): Figure {
  const main = showMoney(amount, o);
  if (o.hide || o.second === "NONE" || o.second === o.currency) return { main, sub: null };
  if (o.second === NATIVE) return o.unit === "USD" ? { main, sub: null } : { main, sub: money(Math.abs(amount), o.unit) };
  const usd = usdWorth(amount, o.unit, o.rates);
  const perUsd = o.second === "USD" ? 1 : o.rates?.perUsd[o.second];
  if (usd === null || !perUsd || !(perUsd > 0)) return { main, sub: null };
  return { main, sub: `\u2248${showMoney(Math.abs(amount), { unit: o.unit, currency: o.second, rates: o.rates })}` };
}

/** What a wallet's own coin and its stablecoins are worth together, in that coin, at the coin's price. Without a price the dollars cannot be turned into the coin, so only the coin counts. */
export function walletValue(native: number | null, stable: number | null, nativeUsd: number | null | undefined): number | null {
  if (native === null && stable === null) return null;
  const coins = stable !== null && nativeUsd && nativeUsd > 0 ? stable / nativeUsd : 0;
  return (native ?? 0) + coins;
}

/**
 * The small line under a portfolio when part of it is stablecoins: the coin part, a comma, then the stablecoins in dollars ("2.34 SOL, $50.00 stablecoins"). `total` is the
 * whole portfolio in the coin with the stablecoins counted in it, so the coin part is what is left once the stablecoins (at the coin's price) are taken out. Null when
 * there is nothing to show.
 */
export function nativeAndStable(total: number, stable: number | null, nativeUsd: number | null | undefined, unit: Unit): string | null {
  if (stable === null || !(stable > 0.005) || !nativeUsd || !(nativeUsd > 0)) return null;
  const coinPart = Math.max(0, total - stable / nativeUsd);
  return `${money(coinPart, unit)}, $${stable.toLocaleString("en-US", { minimumFractionDigits: 2, maximumFractionDigits: 2 })} stablecoins`;
}
