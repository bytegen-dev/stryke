"use client";

import Link from "next/link";
import { AlertList } from "@/components/AlertsPanel";
import { MarkLoader } from "@/components/MarkLoader";
import { SignInGate } from "@/components/SignInGate";
import { useMe } from "@/components/useMe";
import { useWatchData } from "@/components/useWatchData";
import { ago } from "@/lib/ago.ts";
import { money } from "@/lib/cotrader/rules.ts";
import { shortMint } from "@/lib/format.ts";
import { cn } from "@/lib/utils";

function Stat({ label, value, tone }: { label: string; value: string; tone?: "good" | "bad" }) {
  return (
    <div className="flex flex-col gap-1 border border-border bg-secondary p-4">
      <dt className="text-xs text-muted-foreground">{label}</dt>
      <dd className={cn("font-heading text-2xl font-bold tabular-nums", tone === "good" && "text-primary", tone === "bad" && "text-destructive")}>{value}</dd>
    </div>
  );
}

/** The Overview screen: the numbers that matter across every watched wallet, the open positions, and the latest alerts. */
export function OverviewPanel() {
  const me = useMe();
  const { data, now, failed } = useWatchData(me !== undefined && me !== null);

  if (me === undefined) return <p className="animate-pulse text-sm text-muted-foreground">Loading&hellip;</p>;
  if (me === null) return <SignInGate text="Connect to see your wallets, positions and alerts in one place." />;
  if (!data) {
    return failed ? (
      <p role="alert" className="border border-destructive/50 bg-destructive/10 px-3.5 py-3 text-sm font-bold">Couldn&rsquo;t load your overview. Check your connection and reopen this screen.</p>
    ) : (
      <MarkLoader className="size-8" />
    );
  }

  if (data.watches.length === 0) {
    return (
      <section className="flex max-w-xl flex-col gap-4 border border-border bg-secondary p-5 sm:p-6" aria-label="Get started">
        <h2 className="text-lg font-bold">Watch your first wallet</h2>
        <p className="text-sm leading-relaxed text-muted-foreground">Point the co-trader at a wallet. It reads the history, learns what is held, and from then on tells you when your own rules are met.</p>
        <Link href="/watch" className="cut-btn cut-btn-solid inline-flex h-11 w-fit items-center px-6 text-sm font-bold">
          Watch a wallet
        </Link>
      </section>
    );
  }

  const positions = data.watches.flatMap((w) => w.view.map((p) => ({ ...p, unit: w.unit, wallet: w.wallet })));
  const sameUnit = data.watches.every((w) => w.unit === data.watches[0].unit);
  const today = data.watches.reduce((sum, w) => sum + w.resultToday, 0);
  const lastChecked = data.watches.reduce<number | null>((m, w) => (w.checkedAt === null ? m : Math.max(m ?? 0, w.checkedAt)), null);

  return (
    <div className="flex flex-col gap-8">
      <dl className="grid grid-cols-2 gap-3 lg:grid-cols-4">
        <Stat label="Today so far" value={sameUnit ? money(today, data.watches[0].unit) : "Mixed units"} tone={!sameUnit || today === 0 ? undefined : today > 0 ? "good" : "bad"} />
        <Stat label="Open positions" value={String(positions.length)} />
        <Stat label="Wallets watched" value={`${data.watches.length} of ${data.max}`} />
        <Stat label="Credits" value={me.credits.toLocaleString("en-US")} />
      </dl>
      {lastChecked !== null && <p className="-mt-4 text-xs text-muted-foreground">Last checked {ago(lastChecked, now)}. Open <Link href="/watch" className="font-bold underline underline-offset-4 hover:text-primary">Watch</Link> to check now.</p>}

      <section aria-label="Open positions" className="flex flex-col border border-border bg-secondary">
        <div className="flex items-baseline justify-between border-b border-border px-4 py-3">
          <h2 className="text-base font-bold">Open positions</h2>
          <Link href="/watch" className="text-sm font-bold text-primary underline-offset-4 hover:underline">Manage</Link>
        </div>
        {positions.length === 0 ? (
          <p className="px-4 py-4 text-sm leading-relaxed text-muted-foreground">Nothing open right now. When a watched wallet buys a coin, it shows here.</p>
        ) : (
          <div className="overflow-x-auto px-4">
            <table className="w-full min-w-[420px] text-sm">
              <thead>
                <tr className="border-b border-border text-left text-muted-foreground">
                  <th className="py-2 pr-3 font-normal">Coin</th>
                  <th className="py-2 pr-3 text-right font-normal">Worth now</th>
                  <th className="py-2 text-right font-normal">Gain</th>
                </tr>
              </thead>
              <tbody>
                {positions.map((p) => (
                  <tr key={`${p.wallet}:${p.mint}`} className="border-b border-border/60 last:border-b-0">
                    <td className="py-2.5 pr-3 font-bold" title={p.mint}>{shortMint(p.mint)}</td>
                    <td className="py-2.5 pr-3 text-right tabular-nums">{p.value === null ? <span className="text-muted-foreground">No price</span> : money(p.value, p.unit)}</td>
                    <td className={cn("py-2.5 text-right font-bold tabular-nums", p.gainPct === null ? "text-muted-foreground" : p.gainPct >= 0 ? "text-primary" : "text-destructive")}>{p.gainPct === null ? "" : `${p.gainPct >= 0 ? "+" : "-"}${Math.abs(p.gainPct).toFixed(0)}%`}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </section>

      <section aria-label="Latest alerts" className="flex flex-col border border-border bg-secondary">
        <div className="flex items-baseline justify-between border-b border-border px-4 py-3">
          <h2 className="text-base font-bold">Latest alerts</h2>
          <Link href="/alerts" className="text-sm font-bold text-primary underline-offset-4 hover:underline">See all</Link>
        </div>
        <AlertList alerts={data.alerts.slice(0, 5)} now={now} empty="Nothing yet. When one of your rules is met, or you open a new position, it shows here." />
      </section>
    </div>
  );
}
