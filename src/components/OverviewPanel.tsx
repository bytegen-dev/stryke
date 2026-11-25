"use client";

import { BellRing, Eye, Radar, Target, Wallet } from "lucide-react";
import Link from "next/link";
import { AlertList } from "@/components/AlertsPanel";
import { AnimatedEye, EmptyState, Section, StatTile } from "@/components/kit/kit";
import { MarkLoader } from "@/components/MarkLoader";
import { useMoney } from "@/components/SettingsProvider";
import { PositionRows } from "@/components/PositionRows";
import { SignInGate } from "@/components/SignInGate";
import { useMe } from "@/components/useMe";
import { useWatchData, type WatchData } from "@/components/useWatchData";
import { ago } from "@/lib/ago.ts";

/** The Overview, from data already in hand: the numbers that matter across every watched wallet, the open positions and the latest alerts. */
export function OverviewView({ data, now }: { data: WatchData; now: number }) {
  const fmt = useMoney();
  if (data.watches.length === 0) {
    return (
      <Section title="Get started" icon={Radar}>
        <EmptyState
          icon={AnimatedEye}
          title="Watch your first wallet"
          action={
            <Link href="/watch" className="cut-btn cut-btn-solid mt-1 inline-flex h-11 items-center px-6 text-sm font-bold">
              Watch a wallet
            </Link>
          }
        >
          Point the co-trader at the wallet you trade with. It reads the history, learns what is held, and from then on tells you when your own rules are met.
        </EmptyState>
      </Section>
    );
  }

  const positions = data.watches.flatMap((w) => w.view.map((p) => ({ ...p, unit: w.unit })));
  const sameUnit = data.watches.every((w) => w.unit === data.watches[0].unit);
  const today = data.watches.reduce((sum, w) => sum + w.resultToday, 0);
  const lastChecked = data.watches.reduce<number | null>((m, w) => (w.checkedAt === null ? m : Math.max(m ?? 0, w.checkedAt)), null);
  const alertsToday = data.alerts.filter((a) => now - a.at < 86_400).length;
  const balances = data.watches.map((w) => w.solBalance).filter((b): b is number => b !== null);
  const balance = balances.reduce((a, b) => a + b, 0);
  const coins = positions.reduce((sum, p) => sum + (p.value ?? 0), 0);

  return (
    <div className="flex flex-col gap-6">
      <dl className="grid grid-cols-2 gap-3 lg:grid-cols-4">
        <StatTile icon={Wallet} label="Wallet balance" value={balances.length === 0 ? "Not read" : fmt(balance)} hint={coins > 0 ? `+ ${fmt(coins)} in coins` : `${data.watches.length} of ${data.max} wallets watched`} />
        <StatTile icon={Target} label="Today so far" value={sameUnit ? fmt(today) : "Mixed units"} tone={!sameUnit || today === 0 ? undefined : today > 0 ? "good" : "bad"} hint={lastChecked === null ? "Reading your wallets" : `Checked ${ago(lastChecked, now)}`} />
        <StatTile icon={Eye} label="Open positions" value={positions.length} />
        <StatTile icon={BellRing} label="Alerts, last 24 hours" value={alertsToday} />
      </dl>

      <div className="grid gap-6 lg:grid-cols-[1.2fr_1fr]">
        <Section title="Open positions" icon={Eye} action={<Link href="/watch" className="text-sm font-bold text-primary underline-offset-4 hover:underline">Manage</Link>}>
          {positions.length === 0 ? (
            <EmptyState icon={Radar} title="Waiting for the next trade">
              When a watched wallet buys a coin, it shows here.
            </EmptyState>
          ) : (
            <div className="px-4">
              <PositionRows positions={positions} now={now} />
            </div>
          )}
        </Section>

        <Section title="Latest alerts" icon={BellRing} action={<Link href="/alerts" className="text-sm font-bold text-primary underline-offset-4 hover:underline">See all</Link>}>
          <AlertList flat alerts={data.alerts.slice(0, 5)} now={now} empty="When one of your rules is met, or you open a new position, it shows here." />
        </Section>
      </div>
    </div>
  );
}

export function OverviewPanel() {
  const me = useMe();
  const { data, now, failed } = useWatchData(me !== undefined && me !== null);

  if (me === undefined) return <p className="animate-pulse text-sm text-muted-foreground">Loading&hellip;</p>;
  if (me === null) return <SignInGate text="Connect to see your wallets, positions and alerts in one place." />;
  if (!data) {
    return failed ? (
      <p role="alert" className="border border-destructive/50 bg-destructive/10 px-3.5 py-3 text-sm font-bold">Couldn&rsquo;t load your overview. Check your connection and reopen this screen.</p>
    ) : (
      <MarkLoader className="size-8 text-primary" />
    );
  }
  return <OverviewView data={data} now={now} />;
}
