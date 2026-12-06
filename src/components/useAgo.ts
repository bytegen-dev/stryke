"use client";

import { useTranslations } from "next-intl";

/**
 * How long ago something happened, in the person's language: "just now", "5m ago", "3h ago", "2d ago". Both times are seconds since 1970.
 * `span` is the length of time between two moments with no "ago" ("5m"), for how long a trade was held.
 * The server keeps its own English `ago` (`lib/ago.ts`) for what is not drawn on a page.
 */
export function useAgo() {
  const t = useTranslations("time");
  const ago = (seconds: number, now: number): string => {
    const d = Math.max(0, now - seconds);
    if (d < 60) return t("justNow");
    if (d < 3600) return t("mAgo", { n: Math.floor(d / 60) });
    if (d < 86400) return t("hAgo", { n: Math.floor(d / 3600) });
    return t("dAgo", { n: Math.floor(d / 86400) });
  };
  const span = (from: number, to: number): string => {
    const d = Math.max(0, to - from);
    if (d < 60) return t("under1m");
    if (d < 3600) return t("m", { n: Math.floor(d / 60) });
    if (d < 86400) return t("h", { n: Math.floor(d / 3600) });
    return t("d", { n: Math.floor(d / 86400) });
  };
  return Object.assign(ago, { span });
}
