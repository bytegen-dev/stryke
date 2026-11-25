import { money } from "./cotrader/rules.ts";

/** What is needed to show a SOL amount in another currency: dollars per SOL, and units of each fiat currency per dollar. */
export interface Rates {
  solUsd: number;
  /** Units of the currency per one US dollar, by code. */
  perUsd: Record<string, number>;
}

export const HIDDEN = "••••";

/**
 * Shows an amount of SOL in the viewer's currency. SOL stays SOL. A fiat currency is the amount times the dollar price of SOL times that currency's rate; when the
 * rates are not known yet it falls back to SOL rather than showing a wrong number. `hide` shows dots instead of any amount.
 */
export function showMoney(sol: number, o: { currency: string; rates: Rates | null; hide?: boolean }): string {
  if (o.hide) return HIDDEN;
  if (o.currency === "SOL") return money(sol, "SOL");
  const perUsd = o.currency === "USD" ? 1 : o.rates?.perUsd[o.currency];
  if (!o.rates || !(o.rates.solUsd > 0) || !perUsd || !(perUsd > 0)) return money(sol, "SOL");
  const value = sol * o.rates.solUsd * perUsd;
  const abs = Math.abs(value);
  // Small amounts keep their cents (or more for a currency worth little per unit); large ones drop them.
  const digits = abs >= 1000 ? 0 : abs >= 1 ? 2 : abs >= 0.01 ? 3 : 4;
  try {
    return new Intl.NumberFormat("en-US", { style: "currency", currency: o.currency, currencyDisplay: "narrowSymbol", minimumFractionDigits: Math.min(digits, o.currency === "JPY" ? 0 : 2), maximumFractionDigits: o.currency === "JPY" ? 0 : digits }).format(value);
  } catch {
    return money(sol, "SOL");
  }
}
