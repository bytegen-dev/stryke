"use client";

import { usePathname, useRouter } from "next/navigation";
import { useTranslations } from "next-intl";
import { useCallback, useEffect, useRef, useState } from "react";
import { Modal } from "@/components/kit/Modal";
import { reviewProposals } from "@/lib/copy/review.ts";
import type { CopyEvent, CopySub } from "@/lib/copy/store.ts";
import { PERP_TRADE_EVENT, COPY_REVIEW_EVENT } from "@/lib/paper/events.ts";

/** A confirmation not answered in this long (ms) is dropped by the worker (copyWorker's CONFIRM_WINDOW_MS). */
const WINDOW_MS = 2 * 60_000;

/**
 * Where a copy that is waiting for an answer is reviewed: from its notification (the address carries `?copy=<id>`) or from the Confirm button of the list. It opens the same order
 * dialog a CoTrader's suggestion does, filled in, on the person's own account (demo or Hyperliquid), one order after another when a trade closes one side and opens the other.
 * Nothing is placed until they press the button there; when the last order has gone through, the copy is marked done.
 */
export function CopyReviewHost() {
  const t = useTranslations("perps");
  const c = useTranslations("common");
  const router = useRouter();
  const pathname = usePathname();
  const [gone, setGone] = useState(false);
  const running = useRef<string | null>(null);

  const review = useCallback(async (id: string) => {
    if (running.current === id) return;
    running.current = id;
    try {
      const res = await fetch("/api/perps/copy", { cache: "no-store" });
      const data = res.ok ? ((await res.json()) as { subs: CopySub[]; events: CopyEvent[] }) : null;
      const ev = data?.events.find((e) => e.id === id);
      const sub = data?.subs.find((s) => s.id === ev?.subId);
      if (!data || !ev || !sub || ev.status !== "pending" || Date.now() - ev.createdAt >= WINDOW_MS) {
        setGone(true);
        running.current = null;
        return;
      }
      const orders = reviewProposals(ev, sub.mode === "live");
      const next = (i: number) => {
        if (i >= orders.length) {
          void fetch(`/api/perps/copy/events/${id}`, { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ done: true }) }).finally(() => {
            running.current = null;
          });
          return;
        }
        window.dispatchEvent(new CustomEvent(PERP_TRADE_EVENT, { detail: { ...orders[i], settled: (placed: boolean) => (placed ? next(i + 1) : (running.current = null)) } }));
      };
      next(0);
    } catch {
      running.current = null;
    }
  }, []);

  useEffect(() => {
    const on = (e: Event) => {
      const id = (e as CustomEvent<{ id?: string }>).detail?.id;
      if (id) void review(id);
    };
    window.addEventListener(COPY_REVIEW_EVENT, on);
    return () => window.removeEventListener(COPY_REVIEW_EVENT, on);
  }, [review]);

  // A notification opens the app at an address with `?copy=<id>`: review it once, then take the mark off the address.
  useEffect(() => {
    const params = new URLSearchParams(window.location.search);
    const id = params.get("copy");
    if (!id) return;
    // Started a moment later, so the review's own state changes do not happen inside this effect.
    const start = setTimeout(() => void review(id), 0);
    params.delete("copy");
    const q = params.toString();
    router.replace(`${pathname}${q ? `?${q}` : ""}`, { scroll: false });
    return () => clearTimeout(start);
  }, [pathname, review, router]);

  if (!gone) return null;
  return (
    <Modal open onClose={() => setGone(false)} title={t("nothingToReview")} className="sm:max-w-md">
      <p className="text-sm leading-relaxed text-muted-foreground">{t("copyReviewGone")}</p>
      <div className="flex justify-end pt-1">
        <button type="button" onClick={() => setGone(false)} className="cut-btn cut-btn-solid inline-flex h-11 items-center px-6 text-sm font-bold">
          {c("close")}
        </button>
      </div>
    </Modal>
  );
}
