/** The languages the app is offered in, each named in its own language so a person can find theirs whatever the app is set to. */
export const LOCALES = [
  { code: "en", name: "English" },
  { code: "zh", name: "中文" },
  { code: "de", name: "Deutsch" },
  { code: "fr", name: "Français" },
  { code: "es", name: "Español" },
  { code: "ja", name: "日本語" },
  { code: "ko", name: "한국어" },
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

/** Keeps the chosen language in this browser for a year. */
export function rememberLocale(code: Locale): void {
  document.cookie = `${LOCALE_COOKIE}=${code}; path=/; max-age=31536000; samesite=lax`;
}
