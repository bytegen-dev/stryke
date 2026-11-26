"use client";

import { BellRing, Bot, Layers, Plus, Radar, Target, Wallet } from "lucide-react";
import Link from "next/link";
import { useEffect, useState } from "react";
import { AlertList } from "@/components/AlertsPanel";
import { CyclingIcon } from "@/components/kit/CyclingIcon";
import { EmptyState, Section, SplitStatTile, StatTile } from "@/components/kit/kit";
import { OverviewSkeleton } from "@/components/skeletons";
import { useFigure, useMoney, useSettings, useSolUsd } from "@/components/SettingsProvider";
import { PnlToggle, usePnlRange } from "@/components/PnlToggle";
import { PositionRows } from "@/components/PositionRows";
import { SyncButton } from "@/components/SyncButton";
import { SignInGate } from "@/components/SignInGate";
import { useMe } from "@/components/useMe";
import { useWatchData, type WatchData } from "@/components/useWatchData";
import { ago } from "@/lib/ago.ts";
import { pushToast } from "@/lib/toasts.ts";
import { solAndUsdc, walletSol } from "@/lib/displayMoney.ts";

/** How many CoTraders the person has, or null until that is known. */
function useAgentCount(signedIn: boolean): number | null {
  const [count, setCount] = useState<number | null>(null);
  useEffect(() => {
    if (!signedIn) return;
    let alive = true;
    fetch("/api/agent", { cache: "no-store" })
      .then((r) => (r.ok ? (r.json() as Promise<{ agents?: unknown[] }>) : null))
      .then((j) => alive && Array.isArray(j?.agents) && setCount(j.agents.length))
      .catch(() => {});
    return () => {
      alive = false;
    };
  }, [signedIn]);
  return count;
}

/** How many open positions the Overview lists. The rest are on the Trades page. */
const SHOWN = 10;

/** Stands in for a figure that has not been read yet. */
const DASHES = "\u2013\u2013\u2013";

/** The Overview, from data already in hand: the numbers that matter across every watched wallet, the open positions and the latest alerts. */
export function OverviewView({ data, now, agents = null, onSync }: { data: WatchData; now: number; /** How many CoTraders the person has, once known. */ agents?: number | null; /** Runs a sync of the wallets and reads the result. Without it there is no sync button. */ onSync?: () => Promise<void> }) {
  const fmt = useMoney();
  const figure = useFigure();
  const [pnlRange] = usePnlRange();
  const { settings } = useSettings();
  const solUsd = useSolUsd();
  if (data.watches.length === 0) {
    return (
      <Section title="Get started" icon={Radar}>
        <EmptyState
          icon={CyclingIcon}
          title="Add your first wallet"
          action={
            <Link href="/wallets?add=1" className="cut-btn cut-btn-solid mt-1 inline-flex h-11 items-center gap-2 px-6 text-sm font-bold">
              <Plus className="size-4" aria-hidden /> Add a wallet
            </Link>
          }
        >
          Add the wallet you trade with, or one you wish to track. The CoTrader reads its history, learns what it holds, and from then on tells you when your own rules are met.
        </EmptyState>
      </Section>
    );
  }

  const positions = data.watches.flatMap((w) => w.view.map((p) => ({ ...p, unit: w.unit })));
  const sameUnit = data.watches.every((w) => w.unit === data.watches[0].unit);
  const lastChecked = data.watches.reduce<number | null>((m, w) => (w.checkedAt === null ? m : Math.max(m ?? 0, w.checkedAt)), null);
  const alertsToday = data.alerts.filter((a) => now - a.at < 86_400).length;
  const balances = data.watches.map((w) => walletSol(w.solBalance, w.usdcBalance, solUsd)).filter((b): b is number => b !== null);
  const balance = balances.reduce((a, b) => a + b, 0);
  const pnl = data.watches.reduce((sum, w) => sum + w.pnl[pnlRange], 0);
  const pnlFigure = figure(pnl);
  const coins = positions.reduce((sum, p) => sum + (p.value ?? 0), 0);
  const portfolioFigure = figure(balance + coins);
  const usdc = data.watches.reduce((sum, w) => sum + (w.usdcBalance ?? 0), 0);
  const portfolioSub = (settings.second === "SOL" && !settings.hideBalances ? solAndUsdc(balance + coins, usdc, solUsd) : null) ?? portfolioFigure.sub;

  return (
    <div className="flex flex-col gap-6">
      <dl className="grid auto-rows-fr grid-cols-2 gap-3 lg:grid-cols-4">
        <StatTile icon={Wallet} label="Portfolio" href="/wallets" loading={lastChecked === null} value={balances.length === 0 ? (lastChecked === null ? DASHES : "Not read") : portfolioFigure.main} hint={[portfolioSub, coins > 0 ? `${fmt(coins)} in tokens` : `${data.watches.length} of ${data.max} wallets watched`].filter(Boolean).join(" · ")} />
        <StatTile icon={Target} label="P&L" action={<PnlToggle />} loading={lastChecked === null} value={lastChecked === null ? DASHES : sameUnit ? pnlFigure.main : "Mixed units"} tone={!sameUnit || pnl === 0 ? undefined : pnl > 0 ? "good" : "bad"} hint={[pnlFigure.sub, lastChecked === null ? "Reading your wallets" : `Synced ${ago(lastChecked, now)}`].filter(Boolean).join(" · ")} />
        <StatTile icon={Layers} label="Open positions" href="/trades" value={positions.length} corner={onSync ? <SyncButton onSync={onSync} /> : undefined} />
        <SplitStatTile top={{ icon: Bot, label: "Agents", value: agents ?? DASHES, href: "/agents" }} bottom={{ icon: BellRing, label: "Alerts, 24h", value: alertsToday, href: "/alerts" }} />
      </dl>

      <div className="grid gap-6 lg:grid-cols-[1.2fr_1fr]">
        <Section title="Open positions" icon={Layers} action={<Link href="/trades" className="text-sm font-bold text-primary underline-offset-4 hover:underline">Manage</Link>}>
          {positions.length === 0 ? (
            <EmptyState icon={Radar} title="Waiting for the next trade">
              When a watched wallet buys a token, it shows here.
            </EmptyState>
          ) : (
            <div className="px-4">
              <PositionRows positions={positions.slice(0, SHOWN)} now={now} />
              {positions.length > SHOWN && (
                <p className="border-t border-border/60 py-3.5 text-sm text-muted-foreground">
                  Showing {SHOWN} of {positions.length}. Manage the rest on the{" "}
                  <Link href="/trades" className="font-bold text-foreground underline underline-offset-4 hover:text-primary">
                    Trades page
                  </Link>
                  .
                </p>
              )}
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
  const { data, now, failed, reload } = useWatchData(me !== undefined && me !== null);
  const agents = useAgentCount(me !== undefined && me !== null);

  /** The same sync the Wallets screen runs: check every watched wallet now (this also tells the server the time zone, for "today"), then read what it stored. */
  async function sync() {
    try {
      const res = await fetch("/api/watch/check", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ utcOffsetMinutes: -new Date().getTimezoneOffset() }), signal: AbortSignal.timeout(45_000) });
      if (!res.ok) {
        const j = (await res.json().catch(() => null)) as { error?: unknown } | null;
        pushToast({ id: `sync-failed:${Date.now()}`, title: "Couldn't sync your wallets", body: typeof j?.error === "string" ? j.error : "Try again in a moment.", tone: "bad", kind: "info", silent: true });
      }
    } catch (e) {
      // Slow is not broken: the server carries on, and what it has stored so far is read below.
      if (!(e instanceof DOMException && e.name === "TimeoutError")) pushToast({ id: `sync-failed:${Date.now()}`, title: "Couldn't reach the server", body: "Check your connection and try again.", tone: "bad", kind: "info", silent: true });
    }
    await reload();
  }

  if (me === undefined) return <OverviewSkeleton />;
  if (me === null) return <SignInGate text="Connect to see your wallets, positions and alerts in one place." />;
  if (!data) {
    return failed ? (
      <p role="alert" className="border border-destructive/50 bg-destructive/10 px-3.5 py-3 text-sm font-bold">Couldn&rsquo;t load your overview. Check your connection and reopen this screen.</p>
    ) : (
      <OverviewSkeleton />
    );
  }
  return <OverviewView data={data} now={now} agents={agents} onSync={sync} />;
}
