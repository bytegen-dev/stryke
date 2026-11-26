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
    // A currency with no minor unit (yen, won, dong, ...) is shown whole; the others keep their cents, and small amounts get more digits so they do not show as zero.
    const natural = new Intl.NumberFormat("en-US", { style: "currency", currency: o.currency }).resolvedOptions().minimumFractionDigits ?? 2;
    return new Intl.NumberFormat("en-US", { style: "currency", currency: o.currency, currencyDisplay: "narrowSymbol", minimumFractionDigits: natural === 0 ? 0 : Math.min(digits, natural), maximumFractionDigits: natural === 0 ? 0 : Math.max(digits, natural) }).format(value);
  } catch {
    return money(sol, "SOL");
  }
}

export interface Figure {
  /** The big figure. */
  main: string;
  /** The small line under it, or null when there is none to show. */
  sub: string | null;
}

/**
 * One figure the way the viewer chose: the big one in their main currency and, under it, the same amount in their second currency. The small line never
 * has a sign (the big figure already says gain or loss), it is marked "≈" when it is a converted currency, and it is left out when it would repeat the big
 * figure, when there is none chosen, when balances are hidden, or when the rates are not known yet.
 */
export function showFigure(sol: number, o: { currency: string; second: string; rates: Rates | null; hide?: boolean }): Figure {
  const main = showMoney(sol, o);
  if (o.hide || o.second === "NONE" || o.second === o.currency) return { main, sub: null };
  if (o.second === "SOL") return { main, sub: money(Math.abs(sol), "SOL") };
  const text = showMoney(Math.abs(sol), { currency: o.second, rates: o.rates });
  // showMoney falls back to SOL when the rates are not known: that is not a second currency, so there is no line.
  return { main, sub: /SOL$/.test(text) ? null : `\u2248${text}` };
}

/** What a wallet's SOL and USDC are worth together, in SOL, at the SOL price. Without a price the dollars cannot be turned into SOL, so only the SOL counts. */
export function walletSol(sol: number | null, usdc: number | null, solUsd: number | null | undefined): number | null {
  if (sol === null && usdc === null) return null;
  const dollars = usdc !== null && solUsd && solUsd > 0 ? usdc / solUsd : 0;
  return (sol ?? 0) + dollars;
}

/**
 * The small SOL line under a portfolio when part of it is USDC: the SOL part, a comma, then the USDC in dollars ("2.34 SOL, 50.00 USDC"). `totalSol` is the whole
 * portfolio in SOL with the USDC counted in it, so the SOL part is what is left once the USDC (at the SOL price) is taken out. Null when there is no USDC to show.
 */
export function solAndUsdc(totalSol: number, usdc: number | null, solUsd: number | null | undefined): string | null {
  if (usdc === null || !(usdc > 0.005) || !solUsd || !(solUsd > 0)) return null;
  const solPart = Math.max(0, totalSol - usdc / solUsd);
  return `${money(solPart, "SOL")}, ${usdc.toLocaleString("en-US", { minimumFractionDigits: 2, maximumFractionDigits: 2 })} USDC`;
}
