"use client";

import { useDemoMode } from "@/components/demo/demoMode";
import { PredictPractice } from "@/components/predict/PredictPractice";
import { Clock, Settings, Target } from "lucide-react";
import Link from "next/link";
import { useTranslations } from "next-intl";
import { useEffect, useMemo, useState } from "react";
import { PolymarketIcon } from "@/components/BrandIcons";
import { EmptyState, Pill } from "@/components/kit/kit";
import { Tabs } from "@/components/kit/Tabs";
import { EventCard, type Option } from "@/components/predict/EventCard";
import { OddsBar } from "@/components/predict/OddsBar";
import { PredictGuide } from "@/components/predict/PredictGuide";
import { PredictSettingsDialog } from "@/components/predict/PredictSettingsDialog";
import { LivePositions } from "@/components/predict/LivePositions";
import { Choice, SearchFilterBar } from "@/components/predict/PredictFilter";
import { PageHeader } from "@/components/shell/PageHeader";
import { PredictSkeleton } from "@/components/skeletons";
import { useMoney } from "@/components/SettingsProvider";
import { useAgo } from "@/components/useAgo";
import type { LiveEvent, LiveMarket } from "@/lib/predict/live.ts";
import { useRemembered } from "@/components/useRemembered";
import { isUpDownEvent } from "@/lib/predict/live.ts";

type Sort = "traded" | "soon";
const SORTS: Sort[] = ["traded", "soon"];
const EVERY_MS = 60_000;

/** The Predict screen: live prediction markets, Polymarket's through Jupiter, with their prices now. Trading them for real opens later; to practice, the Demo screen has the same questions. */
export function LiveScreen() {
  const t = useTranslations("predict");
  const nav = useTranslations("nav");
  const pages = useTranslations("pages");
  const [events, setEvents] = useState<LiveEvent[] | null | "failed">(null);
  const [now] = useState(() => Math.floor(Date.now() / 1000));
  const [guiding, setGuiding] = useState(false);
  const [settingsOpen, setSettingsOpen] = useState(false);
  const [tab, setTab] = useState<"markets" | "positions">("markets");
  useEffect(() => {
    let alive = true;
    const load = async () => {
      try {
        const r = await fetch("/api/predict/live", { cache: "no-store" });
        if (!r.ok) throw new Error("no");
        const j = (await r.json()) as { events: LiveEvent[] };
        if (alive) setEvents(j.events);
      } catch {
        if (alive) setEvents((was) => (Array.isArray(was) ? was : "failed"));
      }
    };
    void load();
    const id = window.setInterval(() => document.visibilityState === "visible" && void load(), EVERY_MS);
    return () => {
      alive = false;
      window.clearInterval(id);
    };
  }, []);
  const demo = useDemoMode() === true;
  if (demo) {
    return (
      <div className="flex flex-col gap-8">
        <PageHeader title={nav("predict")} guide={() => setGuiding(true)}>{pages("predictLiveIntro")}</PageHeader>
        <PredictPractice />
        <PredictGuide open={guiding} setOpen={setGuiding} />
      </div>
    );
  }
  if (events === null) return <PredictSkeleton />;
  return (
    <div className="flex flex-col gap-8">
      <PageHeader title={nav("predict")} guide={() => setGuiding(true)}>{pages("predictLiveIntro")}</PageHeader>
      <div className="stagger-in flex flex-col gap-6">
        <div className="flex items-end justify-between gap-4">
          <Tabs label={t("tabsLabel")} value={tab} onChange={setTab} tabs={[{ id: "markets", label: t("tabMarkets") }, { id: "positions", label: t("tabPositions") }]} />
          <button type="button" onClick={() => setSettingsOpen(true)} className="group inline-flex h-10 shrink-0 items-center gap-2 px-1 text-sm font-bold text-muted-foreground transition-colors hover:text-foreground">
            <Settings className="size-4 transition-transform duration-300 group-hover:rotate-90" aria-hidden /> {t("settingsOpen")}
          </button>
        </div>
        {tab === "positions" ? <LivePositions onOpen={() => setTab("markets")} /> : events === "failed" ? (
          <EmptyState icon={Target} title={t("liveDown")}>{t("liveDownText")}</EmptyState>
        ) : (
          <Events events={events} now={now} />
        )}
      </div>
    <PredictGuide open={guiding} setOpen={setGuiding} />
    <PredictSettingsDialog open={settingsOpen} onClose={() => setSettingsOpen(false)} />
    </div>
  );
}

function Events({ events, now }: { events: LiveEvent[]; now: number }) {
  const t = useTranslations("predict");
  const [query, setQuery] = useState("");
  const [category, setCategory] = useRemembered<string>("predict-live-category", "all");
  const [sort, setSort] = useRemembered<Sort>("predict-live-sort", "traded", SORTS);
  // "Up or Down" is not one of Jupiter's categories: it picks out the short rounds, whatever their category, and is offered while there are any.
  const categories = useMemo(() => ["all", ...(events.some(isUpDownEvent) ? ["updown"] : []), ...[...new Set(events.map((e) => e.category))].sort()], [events]);
  const shown = useMemo(() => {
    const q = query.trim().toLowerCase();
    const list = events.filter((e) => (category === "all" || !categories.includes(category) || (category === "updown" ? isUpDownEvent(e) : e.category === category)) && (!q || e.title.toLowerCase().includes(q) || e.markets.some((m) => m.title.toLowerCase().includes(q))));
    return [...list].sort((a, b) => (sort === "traded" ? b.volume - a.volume : (a.close || Infinity) - (b.close || Infinity)));
  }, [events, query, category, sort, categories]);
  const filters = (category !== "all" ? 1 : 0) + (sort !== "traded" ? 1 : 0);
  const label = (c: string) => (t.has(`cat_${c}`) ? t(`cat_${c}`) : c);
  return (
    <div className="flex flex-col gap-5">
      <SearchFilterBar query={query} onQuery={setQuery} count={filters} onClear={() => { setCategory("all"); setSort("traded"); }}>
        <Choice label={t("categoryLabel")} value={category} onChange={setCategory} options={categories.map((c) => ({ value: c, label: label(c) }))} />
        <Choice label={t("sortLabel")} value={sort} onChange={setSort} options={SORTS.map((x) => ({ value: x, label: t(`sort_${x}`) }))} />
      </SearchFilterBar>
      {shown.length === 0 ? (
        <EmptyState icon={Target} title={t("noMarkets")} action={<button type="button" onClick={() => { setQuery(""); setCategory("all"); setSort("traded"); }} className="inline-flex h-11 items-center px-1 text-sm font-bold underline underline-offset-4 hover:text-primary">{t("showAll")}</button>}>
          {t("noMarketsText")}
        </EmptyState>
      ) : (
        <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 sm:gap-4 xl:grid-cols-3">
          {shown.map((e) => <LiveCard key={e.id} event={e} now={now} label={label(e.category)} />)}
        </div>
      )}
    </div>
  );
}

const marketPage = (m: LiveMarket) => `/predict/market/${encodeURIComponent(m.id)}`;
const toOption = (m: LiveMarket): Option => ({ id: m.id, title: m.title, yes: m.yes, href: marketPage(m) });

/** One live event. With several names it is the shared card; a single yes/no question is one link. A market opens on its own page, with its chart and the way to trade it. */
function LiveCard({ event, now, label }: { event: LiveEvent; now: number; label: string }) {
  const t = useTranslations("predict");
  const money = useMoney();
  const ago = useAgo();
  const single = event.markets.length === 1 && event.marketCount === 1 ? event.markets[0] : null;
  const volumeText = t("liveVolume", { volume: money(event.volume, "USD") });
  if (!single) {
    return (
      <EventCard title={event.title} label={label} polymarket={event.provider === "polymarket"} close={event.close} now={now} options={event.markets.map(toOption)} count={event.marketCount} volumeText={volumeText}
        from={{ url: `/api/predict/live?event=${encodeURIComponent(event.id)}`, read: (body) => (body as { markets: LiveMarket[] }).markets.map(toOption) }} />
    );
  }
  return (
    <Link href={marketPage(single)} className="tex-hover corners corners-move relative flex h-full flex-col gap-4 border border-border bg-secondary p-4 transition-colors duration-300 hover:border-primary/50 focus-visible:border-primary/50 focus-visible:outline-none">
      <div className="flex items-start justify-between gap-3">
        <span className="inline-flex items-center gap-1.5 border border-border bg-background/60 px-2 py-0.5 text-xs font-bold text-muted-foreground">
          {event.provider === "polymarket" && <PolymarketIcon className="size-3" />}
          {label}
        </span>
        {event.close > 0 && (
          <Pill tone="muted">
            <Clock className="size-3" aria-hidden /> {t("endsIn", { time: ago.span(now, event.close) })}
          </Pill>
        )}
      </div>
      <h3 className="font-heading text-base font-medium leading-snug">{event.title}</h3>
      <div className="mt-auto flex flex-col gap-2">
        <div className="flex items-baseline justify-between gap-3 text-sm font-bold tabular-nums">
          <span className="text-primary">{t("yesChance", { pct: Math.round(single.yes * 100) })}</span>
          <span className="text-accent">{t("noChance", { pct: 100 - Math.round(single.yes * 100) })}</span>
        </div>
        <OddsBar chance={single.yes} />
      </div>
      <p className="text-xs text-muted-foreground">{volumeText}</p>
    </Link>
  );
}
