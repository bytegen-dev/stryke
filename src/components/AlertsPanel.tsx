"use client";

import { BellRing } from "lucide-react";
import Link from "next/link";
import { InstallButton } from "@/components/InstallButton";
import { EmptyState, Pill, Section } from "@/components/kit/kit";
import { NotifyToggle } from "@/components/NotifyToggle";
import { SignInGate } from "@/components/SignInGate";
import { useMe } from "@/components/useMe";
import { useWatchData } from "@/components/useWatchData";
import { ago } from "@/lib/ago.ts";
import { ALERT_KINDS } from "@/lib/alertKinds.ts";
import type { StoredAlert } from "@/lib/watch/types.ts";
import { cn } from "@/lib/utils";

const TONE_BOX = {
  good: "border-primary/40 bg-primary/10 text-primary",
  bad: "border-destructive/40 bg-destructive/10 text-destructive",
  warn: "border-amber-500/40 bg-amber-500/10 text-amber-500",
  muted: "border-border bg-background/60 text-muted-foreground",
} as const;

function dayLabel(at: number, now: number): string {
  const startOf = (t: number) => new Date(t * 1000).setHours(0, 0, 0, 0);
  const days = Math.round((startOf(now) - startOf(at)) / 86_400_000);
  if (days <= 0) return "Today";
  if (days === 1) return "Yesterday";
  return new Date(at * 1000).toLocaleDateString("en-US", { month: "short", day: "numeric" });
}

function AlertRow({ a, now }: { a: StoredAlert; now: number }) {
  const kind = ALERT_KINDS[a.kind] ?? ALERT_KINDS.opened;
  const tone = a.severity === "alert" && kind.tone === "muted" ? "bad" : kind.tone;
  return (
    <li className="flex gap-3 border-b border-border/60 px-4 py-3.5 last:border-b-0">
      <div className={cn("grid size-9 shrink-0 place-items-center border", TONE_BOX[tone])}>
        <kind.Icon className="size-4" strokeWidth={1.75} aria-hidden />
      </div>
      <div className="flex min-w-0 flex-1 flex-col gap-1">
        <div className="flex flex-wrap items-baseline justify-between gap-x-3 gap-y-1">
          <div className="flex items-center gap-2">
            <span className="text-sm font-bold">{a.title}</span>
            <Pill tone={tone}>{kind.label}</Pill>
          </div>
          <span className="shrink-0 text-xs text-muted-foreground">{ago(a.at, now)}</span>
        </div>
        <p className="text-sm leading-relaxed text-muted-foreground">{a.body}</p>
      </div>
    </li>
  );
}

/** Alerts, newest first. Grouped by day on the Alerts screen; `flat` is a plain short list for the Overview. */
export function AlertList({ alerts, now, empty, flat = false }: { alerts: StoredAlert[]; now: number; empty: React.ReactNode; flat?: boolean }) {
  if (alerts.length === 0) {
    return (
      <EmptyState icon={BellRing} title="No alerts yet">
        {empty}
      </EmptyState>
    );
  }
  if (flat) {
    return (
      <ul>
        {alerts.map((a) => (
          <AlertRow key={a.id} a={a} now={now} />
        ))}
      </ul>
    );
  }
  const groups: { label: string; items: StoredAlert[] }[] = [];
  for (const a of alerts) {
    const label = dayLabel(a.at, now);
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
              <AlertRow key={a.id} a={a} now={now} />
            ))}
          </ul>
        </div>
      ))}
    </div>
  );
}

/** The Alerts screen: how to be told when the app is closed, then everything the rules have raised. */
export function AlertsPanel() {
  const me = useMe();
  const { data, now, failed } = useWatchData(me !== undefined && me !== null);

  if (me === undefined) return <p className="animate-pulse text-sm text-muted-foreground">Loading&hellip;</p>;
  if (me === null) return <SignInGate text="Connect first, so alerts are kept for you and can reach you." />;

  return (
    <div className="flex flex-col gap-6">
      <section aria-label="Notifications" className="flex flex-col gap-3 border border-border bg-secondary p-4 sm:flex-row sm:items-center sm:justify-between sm:p-5">
        <div className="flex items-start gap-3">
          <div className="grid size-9 shrink-0 place-items-center border border-primary/40 bg-primary/10 text-primary">
            <BellRing className="size-4" strokeWidth={1.75} aria-hidden />
          </div>
          <div className="flex flex-col gap-1">
            <h2 className="text-base font-bold">Get them when the app is closed</h2>
            <p className="text-xs leading-relaxed text-muted-foreground">Notifications arrive on this device. Installing the app to your home screen makes them reliable on a phone.</p>
          </div>
        </div>
        <div className="flex flex-col gap-1 sm:items-end">
          <NotifyToggle />
          <InstallButton />
        </div>
      </section>

      {failed && !data && <p role="alert" className="border border-destructive/50 bg-destructive/10 px-3.5 py-3 text-sm font-bold">Couldn&rsquo;t load your alerts. Check your connection and reopen this screen.</p>}
      {data && (
        <Section title="All alerts" icon={BellRing}>
          <AlertList
            alerts={data.alerts}
            now={now}
            empty={
              data.watches.length === 0 ? (
                <>
                  <Link href="/watch" className="font-bold text-primary underline-offset-4 hover:underline">Watch a wallet</Link> and set your rules. Alerts show here when one is met.
                </>
              ) : (
                "When one of your rules is met, or a watched wallet opens a new position, it shows here."
              )
            }
          />
        </Section>
      )}
    </div>
  );
}
