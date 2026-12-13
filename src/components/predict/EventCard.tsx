"use client";

import { ChevronRight, Clock, Search } from "lucide-react";
import Link from "next/link";
import { useTranslations } from "next-intl";
import { useEffect, useRef, useState } from "react";
import { PolymarketIcon } from "@/components/BrandIcons";
import { Pill, Section } from "@/components/kit/kit";
import { Modal } from "@/components/kit/Modal";
import { OddsBar } from "@/components/predict/OddsBar";
import { useJson } from "@/components/research/useJson";
import { Input } from "@/components/ui/input";
import { Skeleton } from "@/components/ui/skeleton";
import { useAgo } from "@/components/useAgo";

/** One name in a question with several, and where it opens. */
export interface Option {
  id: string;
  title: string;
  /** The chance of YES now, 0 to 1. */
  yes: number;
  href: string;
}

/** How many options a card shows before the rest are behind "See all". */
const ON_CARD = 4;
const ON_PAGE = 6;

/** One option: its name, the chance of YES, and an arrow, so it reads as something to press. */
function OptionRow({ option }: { option: Option }) {
  return (
    <Link href={option.href} className="group/row flex w-full items-center gap-2 border border-border bg-background/40 px-3 py-2 transition-colors hover:border-primary/60 hover:bg-primary/10 focus-visible:border-primary/60 focus-visible:outline-none">
      <span className="flex min-w-0 flex-1 flex-col gap-1">
        <span className="flex w-full items-baseline justify-between gap-3 text-sm">
          <span className="min-w-0 truncate">{option.title}</span>
          <span className="shrink-0 font-bold tabular-nums text-primary">{Math.round(option.yes * 100)}%</span>
        </span>
        <OddsBar chance={option.yes} className="w-full" />
      </span>
      <ChevronRight className="size-4 shrink-0 text-muted-foreground transition-transform group-hover/row:translate-x-0.5 group-hover/row:text-primary" aria-hidden />
    </Link>
  );
}

/** Every option of a question, with a search by name. With `from`, the full list is read when it opens and the ones given show meanwhile. */
function OptionsDialog({ title, options, from, onClose }: { title: string; options: Option[]; from?: { url: string; read: (body: unknown) => Option[] }; onClose: () => void }) {
  const t = useTranslations("predict");
  const [query, setQuery] = useState("");
  const [load] = useJson<unknown>(from?.url ?? null);
  const loading = Boolean(from) && load.state === "loading";
  const all = from && load.state === "ready" ? from.read(load.data) : options;
  const q = query.trim().toLowerCase();
  const shown = q ? all.filter((o) => o.title.toLowerCase().includes(q)) : all;
  // An edge of the list fades only while there is more to scroll to past it.
  const list = useRef<HTMLUListElement>(null);
  const [more, setMore] = useState({ above: false, below: false });
  const measure = () => {
    const el = list.current;
    if (!el) return;
    const next = { above: el.scrollTop > 1, below: el.scrollHeight - el.clientHeight - el.scrollTop > 1 };
    setMore((was) => (was.above === next.above && was.below === next.below ? was : next));
  };
  useEffect(() => {
    const frame = requestAnimationFrame(measure);
    return () => cancelAnimationFrame(frame);
  }, [shown.length, loading]);
  const fade = `linear-gradient(to bottom, ${more.above ? "transparent" : "black"}, black 2.5rem, black calc(100% - 2.5rem), ${more.below ? "transparent" : "black"})`;
  return (
    <Modal open onClose={onClose} title={title} className="sm:max-w-lg">
      <div className="flex flex-col gap-3">
        <p className="text-sm text-muted-foreground">{t("pickOption")}</p>
        <div className="relative">
          <Search className="pointer-events-none absolute left-3 top-1/2 size-4 -translate-y-1/2 text-muted-foreground" aria-hidden />
          <Input value={query} onChange={(e) => setQuery(e.target.value)} placeholder={t("searchOptions")} aria-label={t("searchOptions")} className="pl-9" />
        </div>
        <ul ref={list} onScroll={measure} style={{ maskImage: fade, WebkitMaskImage: fade }} className="flex max-h-[50vh] flex-col gap-2 overflow-y-auto">
          {shown.map((o) => <li key={o.id}><OptionRow option={o} /></li>)}
          {loading && <li><Skeleton className="h-12 w-full" /></li>}
          {shown.length === 0 && !loading && <li className="py-6 text-center text-sm text-muted-foreground">{t("noMarkets")}</li>}
        </ul>
      </div>
    </Modal>
  );
}

/** A question with several names, the same on the live and the demo screens. The whole card opens every option; a row goes straight to one. */
export function EventCard({ title, label, polymarket, close, now, options, count, volumeText, from }: {
  title: string;
  label: string;
  polymarket: boolean;
  /** When it closes, in seconds; 0 when unknown. */
  close: number;
  now: number;
  /** The likeliest first. */
  options: Option[];
  /** How many options there are in all. */
  count: number;
  volumeText: string;
  from?: { url: string; read: (body: unknown) => Option[] };
}) {
  const t = useTranslations("predict");
  const ago = useAgo();
  const [open, setOpen] = useState(false);
  return (
    <div className="tex-hover corners corners-move relative flex h-full flex-col gap-4 border border-border bg-secondary p-4 transition-colors duration-300 hover:border-primary/50">
      <button type="button" onClick={() => setOpen(true)} aria-label={t("seeAll", { count })} className="absolute inset-0 focus-visible:outline focus-visible:outline-primary" />
      <div className="flex items-start justify-between gap-3">
        <span className="inline-flex items-center gap-1.5 border border-border bg-background/60 px-2 py-0.5 text-xs font-bold text-muted-foreground">
          {polymarket && <PolymarketIcon className="size-3" />}
          {label}
        </span>
        {close > 0 && (
          <Pill tone="muted">
            <Clock className="size-3" aria-hidden /> {t("endsIn", { time: ago.span(now, close) })}
          </Pill>
        )}
      </div>
      <h3 className="font-heading text-base font-medium leading-snug">{title}</h3>
      {/* The rows sit above the card's button and go straight to one option. */}
      <ul className="relative mt-auto flex flex-col gap-2">
        {options.slice(0, ON_CARD).map((o) => <li key={o.id}><OptionRow option={o} /></li>)}
      </ul>
      {count > Math.min(options.length, ON_CARD) && (
        <button type="button" onClick={() => setOpen(true)} className="relative inline-flex h-9 w-full items-center justify-center border border-primary/50 text-sm font-bold text-primary transition-colors hover:bg-primary/10">
          {t("seeAll", { count })}
        </button>
      )}
      <p className="text-xs text-muted-foreground">{volumeText}</p>
      {open && <OptionsDialog title={title} options={options} from={from} onClose={() => setOpen(false)} />}
    </div>
  );
}

/** On one option's page: the other names of the same question, the likeliest first, each a click away. */
export function OtherOptions({ title, options, count, from }: { title: string; options: Option[]; count: number; from?: { url: string; read: (body: unknown) => Option[] } }) {
  const t = useTranslations("predict");
  const [open, setOpen] = useState(false);
  if (options.length === 0) return null;
  return (
    <Section title={t("otherOptions")}>
      <ul className="flex flex-col gap-2 p-3">
        {options.slice(0, ON_PAGE).map((o) => <li key={o.id}><OptionRow option={o} /></li>)}
      </ul>
      {count > Math.min(options.length, ON_PAGE) + 1 && (
        <div className="px-3 pb-3">
          <button type="button" onClick={() => setOpen(true)} className="inline-flex h-9 w-full items-center justify-center border border-primary/50 text-sm font-bold text-primary transition-colors hover:bg-primary/10">
            {t("seeAll", { count })}
          </button>
        </div>
      )}
      {open && <OptionsDialog title={title} options={options} from={from} onClose={() => setOpen(false)} />}
    </Section>
  );
}
