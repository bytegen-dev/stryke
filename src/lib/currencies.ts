/**
 * The currencies amounts can be shown in: the wallet's own coin (NATIVE — each watch shows its own chain's money: SOL, ETH or BNB) and 50 fiat currencies, with the flag
 * shown beside each. The list, the country behind each currency and the search are Replay's own (../dca-checker/src/lib/fxCurrencies.ts, without the history sources, which
 * are not needed here). Rates come from /api/rates.
 */

import { NATIVE } from "./displayMoney.ts";

export interface Currency {
  code: string;
  name: string;
  symbol: string;
}

const C = (code: string, name: string, symbol: string): Currency => ({ code, name, symbol });

export const CURRENCIES: Currency[] = [
  C(NATIVE, "Wallet's coin", "◎"),
  C("USD", "US Dollar", "$"),
  C("EUR", "Euro", "€"),
  C("GBP", "British Pound", "£"),
  C("JPY", "Japanese Yen", "¥"),
  C("CAD", "Canadian Dollar", "C$"),
  C("AUD", "Australian Dollar", "A$"),
  C("NZD", "New Zealand Dollar", "NZ$"),
  C("CHF", "Swiss Franc", "CHF"),
  C("CNY", "Chinese Yuan", "CN¥"),
  C("INR", "Indian Rupee", "₹"),
  C("KRW", "South Korean Won", "₩"),
  C("HKD", "Hong Kong Dollar", "HK$"),
  C("SGD", "Singapore Dollar", "S$"),
  C("TWD", "Taiwan Dollar", "NT$"),
  C("THB", "Thai Baht", "฿"),
  C("MYR", "Malaysian Ringgit", "RM"),
  C("LKR", "Sri Lankan Rupee", "Rs"),
  C("SEK", "Swedish Krona", "kr"),
  C("NOK", "Norwegian Krone", "kr"),
  C("DKK", "Danish Krone", "kr"),
  C("ZAR", "South African Rand", "R"),
  C("MXN", "Mexican Peso", "MX$"),
  C("BRL", "Brazilian Real", "R$"),
  C("TRY", "Turkish Lira", "₺"),
  C("PLN", "Polish Zloty", "zł"),
  C("CZK", "Czech Koruna", "Kč"),
  C("HUF", "Hungarian Forint", "Ft"),
  C("ILS", "Israeli Shekel", "₪"),
  C("IDR", "Indonesian Rupiah", "Rp"),
  C("PHP", "Philippine Peso", "₱"),
  C("NGN", "Nigerian Naira", "₦"),
  C("GHS", "Ghanaian Cedi", "GH₵"),
  C("KES", "Kenyan Shilling", "KSh"),
  C("EGP", "Egyptian Pound", "E£"),
  C("MAD", "Moroccan Dirham", "MAD"),
  C("TZS", "Tanzanian Shilling", "TSh"),
  C("UGX", "Ugandan Shilling", "USh"),
  C("ZMW", "Zambian Kwacha", "ZK"),
  C("ETB", "Ethiopian Birr", "Br"),
  C("PKR", "Pakistani Rupee", "₨"),
  C("BDT", "Bangladeshi Taka", "৳"),
  C("VND", "Vietnamese Dong", "₫"),
  C("ARS", "Argentine Peso", "AR$"),
  C("CLP", "Chilean Peso", "CL$"),
  C("COP", "Colombian Peso", "CO$"),
  C("PEN", "Peruvian Sol", "S/"),
  C("RUB", "Russian Ruble", "₽"),
  C("UAH", "Ukrainian Hryvnia", "₴"),
  C("AED", "UAE Dirham", "AED"),
  C("SAR", "Saudi Riyal", "SAR"),
  C("QAR", "Qatari Riyal", "QAR"),
];

/** Each currency's country (the euro is the EU), for the flag shown beside it. */
const COUNTRY: Record<string, string> = {
  USD: "US", EUR: "EU", GBP: "GB", JPY: "JP", CAD: "CA", AUD: "AU", NZD: "NZ", CHF: "CH", CNY: "CN", INR: "IN", KRW: "KR", HKD: "HK",
  SGD: "SG", TWD: "TW", THB: "TH", MYR: "MY", LKR: "LK", SEK: "SE", NOK: "NO", DKK: "DK", ZAR: "ZA", MXN: "MX", BRL: "BR", TRY: "TR",
  PLN: "PL", CZK: "CZ", HUF: "HU", ILS: "IL", IDR: "ID", PHP: "PH", NGN: "NG", GHS: "GH", KES: "KE", EGP: "EG", MAD: "MA", TZS: "TZ",
  UGX: "UG", ZMW: "ZM", ETB: "ET", PKR: "PK", BDT: "BD", VND: "VN", ARS: "AR", CLP: "CL", COP: "CO", PEN: "PE", RUB: "RU", UAH: "UA",
  AED: "AE", SAR: "SA", QAR: "QA",
};

/** The flag emoji for a currency: two regional-indicator letters built from its country code. Empty if unknown (the wallet's own coin has none). */
export function flagFor(code: string): string {
  const cc = COUNTRY[code.trim().toUpperCase()];
  return cc ? String.fromCodePoint(...[...cc].map((ch) => 0x1f1e6 + ch.charCodeAt(0) - 65)) : "";
}

const BY_CODE = new Map(CURRENCIES.map((c) => [c.code, c]));

export const currencyByCode = (code: string | undefined | null): Currency | undefined => (code ? BY_CODE.get(code.trim().toUpperCase()) : undefined);

/** Matches on code, name, symbol or the first letters of any word, so "naira", "ngn", "₦" and "south" all find something. */
export function filterCurrencies(query: string): Currency[] {
  const q = query.trim().toLowerCase();
  if (!q) return CURRENCIES;
  const score = (c: Currency) => {
    const code = c.code.toLowerCase();
    const name = c.name.toLowerCase();
    if (code === q) return 0;
    if (code.startsWith(q)) return 1;
    if (name.startsWith(q)) return 2;
    if (name.split(" ").some((w) => w.startsWith(q))) return 3;
    if (name.includes(q) || c.symbol.toLowerCase() === q) return 4;
    return 9;
  };
  return CURRENCIES.map((c) => [c, score(c)] as const)
    .filter(([, s]) => s < 9)
    .sort((a, b) => a[1] - b[1])
    .map(([c]) => c);
}
