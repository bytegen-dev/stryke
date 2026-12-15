"use client";

import { useEffect, useState } from "react";
import { useSearchParams } from "next/navigation";
import { useDemoFeed } from "@/components/paper/demoFeedStore";
import { useFormatter, useTranslations } from "next-intl";
import { AGENT_EVENT, alertAsk, analysisAsk, useDefaultAgent } from "@/components/AgentChat";
import { BellRing, Bot, X } from "lucide-react";
import Link from "next/link";
import { Settings } from "lucide-react";
import { EmptyState, Pill, Section } from "@/components/kit/kit";
import { NotifyBanner } from "@/components/NotifyToggle";
import { SignInGate } from "@/components/SignInGate";
import { AlertsSkeleton } from "@/components/skeletons";
import { useMe } from "@/components/useMe";
import { useWatchData } from "@/components/useWatchData";
import { useTokenBriefs } from "@/components/useTokenBriefs";
import { useAgo } from "@/components/useAgo";
import { ALERT_KINDS } from "@/lib/alertKinds.ts";
import { shortMint } from "@/lib/format.ts";
import type { StoredAlert } from "@/lib/watch/types.ts";
import { cn } from "@/lib/utils";

const TONE_BOX = {
  good: "border-primary/40 bg-primary/10 text-primary",
  bad: "border-destructive/40 bg-destructive/10 text-destructive",
  warn: "border-amber-500/40 bg-amber-500/10 text-amber-500",
  muted: "border-border bg-background/60 text-muted-foreground",
} as const;

function dayLabel(at: number, now: number, t: (k: "today" | "yesterday") => string, date: (d: Date) => string): string {
  const startOf = (t: number) => new Date(t * 1000).setHours(0, 0, 0, 0);
  const days = Math.round((startOf(now) - startOf(at)) / 86_400_000);
  if (days <= 0) return t("today");
  if (days === 1) return t("yesterday");
  return date(new Date(at * 1000));
}

function AlertRow({ a, now, symbol, lit, onNavigate, onDismiss, onOpen, onRead }: { a: StoredAlert; now: number; symbol?: string; /** Shown as found: the alert a link from the bell pointed at. */ lit?: boolean; onNavigate?: () => void; onDismiss?: (id: number) => void; /** Set where the row is a way to the Alerts screen (the bell): clicking the row goes there to this alert. */ onOpen?: (a: StoredAlert) => void; /** Called when the coin or market in the title is opened, so the alert counts as looked at. */ onRead?: (id: number) => void }) {
  const ago = useAgo();
  const agent = useDefaultAgent();
  const t = useTranslations("alerts");
  const kind = ALERT_KINDS[a.kind] ?? ALERT_KINDS.opened;
  const tone = a.severity === "alert" && kind.tone === "muted" ? "bad" : kind.tone;
  // Old alerts store the coin's shortened address in the title. When we know its ticker, swap it in so the row reads "BONK is down 30%" instead of "7xK2…aB3d is down 30%".
  const title = symbol && a.mint ? a.title.replace(shortMint(a.mint), symbol) : a.title;
  return (
    <li
      id={`alert-${a.id}`}
      onClick={onOpen ? () => onOpen(a) : undefined}
      className={cn("group/row relative flex scroll-mt-24 gap-3 border-b border-border/60 px-4 py-3.5 transition-[background-color,box-shadow] duration-700 last:border-b-0", onOpen && "cursor-pointer hover:bg-background/40", lit && "bg-primary/10 shadow-[inset_0_0_0_1px_var(--primary)]")}
    >
      <div className={cn("grid size-9 shrink-0 place-items-center border", TONE_BOX[tone])}>
        <kind.Icon className="size-4" strokeWidth={1.75} aria-hidden />
      </div>
      <div className="flex min-w-0 flex-1 flex-col gap-1">
        <div className={cn("flex items-baseline justify-between gap-y-1", onDismiss ? "gap-x-8" : "flex-wrap gap-x-3")}>
          <div className={cn("flex items-center gap-2", onDismiss && "min-w-0 flex-wrap")}>
            <span className="text-sm font-bold">
              {a.mint || a.ticker ? (() => {
                // The coin's (or market's) name in the title is a link to its page; the rest of the title stays as it is. An alert made by a demo trade leads to its demo page.
                const name = a.ticker || symbol || shortMint(a.mint ?? "");
                const at = title.indexOf(name);
                const link = (text: string) => (
                  <Link
                    href={a.link ?? `/token/${a.mint}`}
                    onClick={(e) => {
                      e.stopPropagation();
                      onRead?.(a.id);
                      onNavigate?.();
                    }}
                    className="underline-offset-4 hover:underline focus-visible:underline">
                    {text}
                  </Link>
                );
                return at < 0 ? link(title) : (
                  <>
                    {title.slice(0, at)}
                    {link(name)}
                    {title.slice(at + name.length)}
                  </>
                );
              })() : title}
            </span>
            <Pill tone={tone}>{t(`kinds.${a.kind in ALERT_KINDS ? a.kind : "opened"}`)}</Pill>
          </div>
          <span className={cn("shrink-0 text-xs text-muted-foreground", onDismiss && "transition-transform duration-200 ease-out group-focus-within/row:-translate-x-5 group-hover/row:-translate-x-5 motion-reduce:transition-none [@media(hover:none)]:-translate-x-5")}>{ago(a.at, now)}</span>
        </div>
        <p className="text-sm leading-relaxed text-muted-foreground">{a.body}</p>
        {/* Any alert can be put to the default CoTrader: it opens the chat and asks. A new position gets the full token analysis; the rest ask what the alert means and what to do. */}
        {agent && (
          <button type="button" onClick={(e) => { e.stopPropagation(); window.dispatchEvent(new CustomEvent(AGENT_EVENT, { detail: { id: agent.id, ask: a.kind === "opened" && a.mint ? analysisAsk(symbol || shortMint(a.mint), a.mint) : alertAsk(title, a.body) } })); }} className="corners-diag inline-flex w-fit items-center gap-1.5 text-sm font-bold text-primary underline-offset-4 hover:underline">
            <Bot className="size-4" aria-hidden /> {t("ask")}
          </button>
        )}
      </div>
      {/* Puts this one alert away. It sits at the top right and slides in from the left on hover (or focus), pushing the time over; on a touch screen it is always there. */}
      {onDismiss && (
        <button
          type="button"
          aria-label={t("dismiss")}
          onClick={(e) => { e.stopPropagation(); onDismiss(a.id); }}
          className="absolute top-3.5 right-3 grid size-5 -translate-x-2 place-items-center text-muted-foreground opacity-0 transition-[opacity,translate,color]! duration-200! ease-out! hover:text-foreground focus-visible:translate-x-0 focus-visible:opacity-100 group-hover/row:translate-x-0 group-hover/row:opacity-100 motion-reduce:transition-none! [@media(hover:none)]:translate-x-0 [@media(hover:none)]:opacity-100"
        >
          <X className="size-3.5 shrink-0" aria-hidden />
        </button>
      )}
    </li>
  );
}

/** Alerts, newest first. Grouped by day on the Alerts screen; `flat` is a plain short list for the Overview. */
export function AlertList({ alerts, now, empty, flat = false, litId, onNavigate, onDismiss, onOpen, onRead }: { alerts: StoredAlert[]; now: number; empty: React.ReactNode; flat?: boolean; onNavigate?: () => void; /** Gives each row an X that puts it away (the new-alerts list only). */ onDismiss?: (id: number) => void; litId?: number | null; onOpen?: (a: StoredAlert) => void; onRead?: (id: number) => void }) {
  const mints = alerts.map((a) => a.mint).filter((m): m is string => !!m);
  const briefs = useTokenBriefs(mints);
  const t = useTranslations("alerts");
  const format = useFormatter();
  const symbolOf = (mint?: string) => (mint ? briefs[mint]?.symbol : undefined);
  if (alerts.length === 0) {
    return (
      <EmptyState icon={BellRing} title={t("none")}>
        {empty}
      </EmptyState>
    );
  }
  if (flat) {
    return (
      <ul>
        {alerts.map((a) => (
          <AlertRow key={a.id} a={a} now={now} symbol={symbolOf(a.mint)} lit={a.id === litId} onNavigate={onNavigate} onDismiss={onDismiss} onOpen={onOpen} onRead={onRead} />
        ))}
      </ul>
    );
  }
  const groups: { label: string; items: StoredAlert[] }[] = [];
  for (const a of alerts) {
    const label = dayLabel(a.at, now, t, (d) => format.dateTime(d, { month: "short", day: "numeric" }));
    const last = groups[groups.length - 1];
    if (last && last.label === label) last.items.push(a);
    else groups.push({ label, items: [a] });
  }
  return (
    <div>
      {groups.map((g) => (
        <div key={g.label}>
          <h3 className="border-b border-border/60 bg-background/40 px-4 py-2 text-xs font-bold text-muted-foreground">{g.label}</h3>
          <ul>
            {g.items.map((a) => (
              <AlertRow key={a.id} a={a} now={now} symbol={symbolOf(a.mint)} lit={a.id === litId} onNavigate={onNavigate} onRead={onRead} />
            ))}
          </ul>
        </div>
      ))}
    </div>
  );
}

/** The Alerts screen: how to be told when the app is closed, then everything the rules have raised. */
export function AlertsPanel() {
  const t = useTranslations("alerts");
  const me = useMe();
  const { data, now, failed } = useWatchData(me !== undefined && me !== null);
  const demo = useDemoFeed(me?.account.id ?? null);
  // The demo account's alerts (kept in this browser) sit among the real ones, newest first.
  const params = useSearchParams();
  const wanted = Number(params.get("highlight"));
  const [litId, setLitId] = useState<number | null>(null);
  const ready = !!data;
  // A link from the bell comes with the alert to show: scroll it to the middle once the list is on the page, light it for a few seconds and take the mark off the address.
  useEffect(() => {
    if (!ready || !Number.isFinite(wanted) || wanted === 0) return;
    window.history.replaceState(null, "", window.location.pathname);
    const timers = [
      setTimeout(() => {
        setLitId(wanted);
        document.getElementById(`alert-${wanted}`)?.scrollIntoView({ block: "center", behavior: "smooth" });
      }, 250),
      setTimeout(() => setLitId(null), 3900),
    ];
    return () => timers.forEach(clearTimeout);
  }, [ready, wanted]);
  const all = data ? [...data.alerts, ...demo.alerts.filter((a) => !demo.dismissed.includes(a.id))].sort((a, b) => b.at - a.at) : [];

  if (me === undefined) return <AlertsSkeleton />;
  if (me === null) return <SignInGate text={t("gate")} />;

  return (
    <div className="flex flex-col gap-6">
      <NotifyBanner />

      {!data && !failed && <AlertsSkeleton />}
      {failed && !data && <p role="alert" className="border border-destructive/50 bg-destructive/10 px-3.5 py-3 text-sm font-bold">{t("failed")}</p>}
      {data && (
        <Section title={t("all")} icon={BellRing}>
          <AlertList
            alerts={all}
            now={now}
            litId={litId}
            empty={
              data.watches.length === 0 && all.length === 0 ? (
t.rich("emptyNoWallet", { link: (chunks) => <Link href="/wallets?add=1" className="font-bold text-primary underline-offset-4 hover:underline">{chunks}</Link> })
              ) : (
                t("empty")
              )
            }
          />
        </Section>
      )}

      <Link href="/settings?highlight=notifications" className="inline-flex w-fit items-center gap-2 text-sm text-muted-foreground underline underline-offset-4 transition-colors hover:text-foreground">
        <Settings className="size-4" aria-hidden /> {t("manage")}
      </Link>
    </div>
  );
}
