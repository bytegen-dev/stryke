import { cookies, headers } from "next/headers";
import { getRequestConfig } from "next-intl/server";
import { DEFAULT_LOCALE, LOCALE_COOKIE, isLocale, localeFromHeader } from "./locales.ts";

/** The language of a request: the one the person chose (a cookie), else the one their browser asks for, else English. A text that is not translated yet shows in English. */
export default getRequestConfig(async () => {
  const chosen = (await cookies()).get(LOCALE_COOKIE)?.value;
  const locale = isLocale(chosen) ? chosen : localeFromHeader((await headers()).get("accept-language"));
  const english = (await import("../../messages/en.json")).default;
  const messages = locale === DEFAULT_LOCALE ? english : mergeDeep(english, (await import(`../../messages/${locale}.json`)).default);
  return { locale, messages };
});

type Tree = { [k: string]: string | Tree };
function mergeDeep(base: Tree, over: Tree): Tree {
  const out: Tree = { ...base };
  for (const [k, v] of Object.entries(over)) out[k] = typeof v === "object" && typeof base[k] === "object" ? mergeDeep(base[k] as Tree, v) : v;
  return out;
}
