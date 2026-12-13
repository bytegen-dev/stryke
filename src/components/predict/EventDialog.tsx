"use client";

import { ChevronRight, Search } from "lucide-react";
import Link from "next/link";
import { useTranslations } from "next-intl";
import { useState } from "react";
import { Modal } from "@/components/kit/Modal";
import { OddsBar } from "@/components/predict/OddsBar";
import { useJson } from "@/components/research/useJson";
import { Input } from "@/components/ui/input";
import { Skeleton } from "@/components/ui/skeleton";
import type { LiveEvent, LiveMarket } from "@/lib/predict/live.ts";

export const marketPage = (m: LiveMarket) => `/predict/market/${encodeURIComponent(m.id)}`;

/** One option of an event: its name, the chance of YES, and an arrow, so it reads as something to press. */
export function OptionRow({ market }: { market: LiveMarket }) {
  return (
    <Link href={marketPage(market)} className="group/row flex w-full items-center gap-2 border border-border bg-background/40 px-3 py-2 transition-colors hover:border-primary/60 hover:bg-primary/10 focus-visible:border-primary/60 focus-visible:outline-none">
      <span className="flex min-w-0 flex-1 flex-col gap-1">
        <span className="flex w-full items-baseline justify-between gap-3 text-sm">
          <span className="min-w-0 truncate">{market.title}</span>
          <span className="shrink-0 font-bold tabular-nums text-primary">{Math.round(market.yes * 100)}%</span>
        </span>
        <OddsBar chance={market.yes} className="w-full" />
      </span>
      <ChevronRight className="size-4 shrink-0 text-muted-foreground transition-transform group-hover/row:translate-x-0.5 group-hover/row:text-primary" aria-hidden />
    </Link>
  );
}

/** Every option of an event, with a search by name. Read when it is opened; the few on the card show while it loads. */
export function EventDialog({ event, onClose }: { event: LiveEvent; onClose: () => void }) {
  const t = useTranslations("predict");
  const [query, setQuery] = useState("");
  const [load] = useJson<{ markets: LiveMarket[] }>(`/api/predict/live?event=${encodeURIComponent(event.id)}`);
  const all = load.state === "ready" ? load.data.markets : event.markets;
  const q = query.trim().toLowerCase();
  const shown = q ? all.filter((m) => m.title.toLowerCase().includes(q)) : all;
  return (
    <Modal open onClose={onClose} title={event.title} className="sm:max-w-lg">
      <div className="flex flex-col gap-3">
        <p className="text-sm text-muted-foreground">{t("pickOption")}</p>
        <div className="relative">
          <Search className="pointer-events-none absolute left-3 top-1/2 size-4 -translate-y-1/2 text-muted-foreground" aria-hidden />
          <Input value={query} onChange={(e) => setQuery(e.target.value)} placeholder={t("searchOptions")} aria-label={t("searchOptions")} className="pl-9" />
        </div>
        <ul className="flex max-h-[50vh] flex-col gap-2 overflow-y-auto">
          {shown.map((m) => <li key={m.id}><OptionRow market={m} /></li>)}
          {load.state === "loading" && <li><Skeleton className="h-12 w-full" /></li>}
          {shown.length === 0 && load.state !== "loading" && <li className="py-6 text-center text-sm text-muted-foreground">{t("noMarkets")}</li>}
        </ul>
      </div>
    </Modal>
  );
}
