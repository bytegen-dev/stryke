"use client";

import { useTranslations } from "next-intl";
import { useEffect, useState } from "react";

const CHECK_MS = 5 * 60_000;

/**
 * Rises from the bottom of the screen when a newer version of the app has been deployed than the one open in this tab, with an Update button that reloads it. The server is asked
 * when the tab comes back into view and every few minutes. It stays quiet in development, where there is no build id.
 */
export function UpdatePrompt() {
  const t = useTranslations("update");
  const [stale, setStale] = useState(false);

  useEffect(() => {
    const mine = process.env.NEXT_PUBLIC_BUILD_ID;
    if (!mine || process.env.NODE_ENV !== "production") return;
    let stopped = false;
    const check = async () => {
      try {
        const res = await fetch("/api/version", { cache: "no-store" });
        const { id } = (await res.json()) as { id: string | null };
        if (!stopped && id && id !== mine) setStale(true);
      } catch {
        /* offline or a failed deploy: ask again later */
      }
    };
    const onVisible = () => document.visibilityState === "visible" && void check();
    const timer = setInterval(check, CHECK_MS);
    document.addEventListener("visibilitychange", onVisible);
    return () => {
      stopped = true;
      clearInterval(timer);
      document.removeEventListener("visibilitychange", onVisible);
    };
  }, []);

  if (!stale) return null;
  return (
    <div role="status" className="fixed inset-x-4 bottom-[max(1rem,env(safe-area-inset-bottom))] z-50 mx-auto flex max-w-md items-center justify-between gap-3 border border-border bg-card px-4 py-3 text-sm [animation:rise_0.4s_ease-out]">
      <span>{t("ready")}</span>
      <button type="button" onClick={() => location.reload()} className="cut-btn cut-btn-solid inline-flex h-9 shrink-0 items-center px-4 text-sm font-bold whitespace-nowrap">
        {t("action")}
      </button>
    </div>
  );
}
