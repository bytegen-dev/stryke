"use client";

import Link from "next/link";
import { InstallButton } from "@/components/InstallButton";
import { NotifyToggle } from "@/components/NotifyToggle";
import { SignInGate } from "@/components/SignInGate";
import { useMe } from "@/components/useMe";
import { useWatchData } from "@/components/useWatchData";
import { ago } from "@/lib/ago.ts";
import type { StoredAlert } from "@/lib/watch/types.ts";
import { cn } from "@/lib/utils";

/** Alerts, newest first. Used on the Alerts screen and, cut short, on the Overview. */
export function AlertList({ alerts, now, empty }: { alerts: StoredAlert[]; now: number; empty: React.ReactNode }) {
  if (alerts.length === 0) return <p className="px-4 py-4 text-sm leading-relaxed text-muted-foreground">{empty}</p>;
  return (
    <ul>
      {alerts.map((a) => (
        <li key={a.id} className="flex flex-col gap-1 border-b border-border/60 px-4 py-3 last:border-b-0">
          <div className="flex items-baseline justify-between gap-3">
            <span className={cn("text-sm font-bold", a.severity === "alert" ? "text-destructive" : a.severity === "warn" ? "text-amber-500" : "")}>{a.title}</span>
            <span className="shrink-0 text-xs text-muted-foreground">{ago(a.at, now)}</span>
          </div>
          <p className="text-sm leading-relaxed text-muted-foreground">{a.body}</p>
        </li>
      ))}
    </ul>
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
      <section aria-label="Notifications" className="flex flex-col gap-2 border border-border bg-secondary p-4 sm:flex-row sm:items-center sm:justify-between sm:p-5">
        <div className="flex flex-col gap-1">
          <h2 className="text-base font-bold">Get them when the app is closed</h2>
          <p className="text-xs leading-relaxed text-muted-foreground">Notifications arrive on this device. Installing the app to your home screen makes them reliable on a phone.</p>
        </div>
        <div className="flex flex-col gap-1 sm:items-end">
          <NotifyToggle />
          <InstallButton />
        </div>
      </section>

      {failed && !data && <p role="alert" className="border border-destructive/50 bg-destructive/10 px-3.5 py-3 text-sm font-bold">Couldn&rsquo;t load your alerts. Check your connection and reopen this screen.</p>}
      {data && (
        <section aria-label="All alerts" className="flex flex-col border border-border bg-secondary">
          <h2 className="border-b border-border px-4 py-3 text-base font-bold">All alerts</h2>
          <AlertList
            alerts={data.alerts}
            now={now}
            empty={
              <>
                Nothing yet. {data.watches.length === 0 ? <><Link href="/watch" className="font-bold text-primary underline-offset-4 hover:underline">Watch a wallet</Link> and set your rules.</> : "When one of your rules is met, or you open a new position, it shows here."}
              </>
            }
          />
        </section>
      )}
    </div>
  );
}
