/** The languages the app is offered in, each named in its own language so a person can find theirs whatever the app is set to. */
export const LOCALES = [
  { code: "en", name: "English", english: "English" },
  { code: "zh", name: "中文", english: "Chinese" },
  { code: "de", name: "Deutsch", english: "German" },
  { code: "fr", name: "Français", english: "French" },
  { code: "es", name: "Español", english: "Spanish" },
  { code: "ja", name: "日本語", english: "Japanese" },
  { code: "ko", name: "한국어", english: "Korean" },
] as const;

export type Locale = (typeof LOCALES)[number]["code"];
export const DEFAULT_LOCALE: Locale = "en";
/** The cookie the chosen language is kept in. The address of a page does not change with the language. */
export const LOCALE_COOKIE = "stryke-locale";

export const isLocale = (v: unknown): v is Locale => typeof v === "string" && LOCALES.some((l) => l.code === v);

/** The best language for an Accept-Language header ("de-DE,de;q=0.9,en;q=0.8"): the first the app has, else English. */
export function localeFromHeader(header: string | null | undefined): Locale {
  for (const part of (header ?? "").split(",")) {
    const code = part.split(";")[0].trim().toLowerCase().split("-")[0];
    if (isLocale(code)) return code;
  }
  return DEFAULT_LOCALE;
}

/** The language of a request to the server: the chosen one (the cookie), else the browser's, else English. The same order as the pages use. */
export function localeOfRequest(cookieHeader: string | null | undefined, acceptLanguage: string | null | undefined): Locale {
  for (const part of (cookieHeader ?? "").split(";")) {
    const [name, ...rest] = part.trim().split("=");
    if (name === LOCALE_COOKIE) {
      const value = rest.join("=");
      if (isLocale(value)) return value;
    }
  }
  return localeFromHeader(acceptLanguage);
}

/** The name of a language in English, for telling the CoTrader which one to answer in. */
export const englishName = (code: Locale): string => LOCALES.find((l) => l.code === code)?.english ?? "English";

/** Keeps the chosen language in this browser for a year. */
export function rememberLocale(code: Locale): void {
  document.cookie = `${LOCALE_COOKIE}=${code}; path=/; max-age=31536000; samesite=lax`;
}
