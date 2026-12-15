"use client";

import { Layers, Target, Wallet } from "lucide-react";
import { useTranslations } from "next-intl";
import { useDemoWatch } from "@/components/demo/useDemoWatch";
import { StatTile } from "@/components/kit/kit";
import { WalletAvatar } from "@/components/kit/WalletAvatar";
import { WalletChoice } from "@/components/paper/WalletChoice";
import { PnlSwitch, usePnlLabel, usePnlView } from "@/components/PnlSwitch";
import { PnlToggle, usePnlRange } from "@/components/PnlToggle";
import { useFigure, useMoney } from "@/components/SettingsProvider";
import { WatchSkeleton } from "@/components/skeletons";
import { shortMint } from "@/lib/format.ts";

/** The Wallets screen in Demo: the demo account alone, with demo money. No live wallet or balance is shown beside it. */
export function DemoWallet() {
  const t = useTranslations("wallets");
  const c = useTranslations("common");
  const { data } = useDemoWatch(true);
  const figure = useFigure();
  const fmt = useMoney();
  const pnlLabel = usePnlLabel();
  const [pnlView] = usePnlView();
  const [range] = usePnlRange();

  if (!data) return <WatchSkeleton />;
  const demo = data.watches[0];
  if (!demo) return <WalletChoice hasSigner={false} onDone={() => {}} />;

  const inTokens = demo.view.reduce((n, v) => n + (v.value ?? 0), 0);
  const open = demo.view.reduce((n, v) => n + (v.value === null || v.free ? 0 : v.value - v.cost), 0);
  const pnl = pnlView === "unrealized" ? open : demo.pnl[range];
  return (
    <section aria-label={demo.name} className="cut-card flex flex-col gap-6 p-5 sm:p-6">
      <div className="flex min-w-0 items-center gap-4">
        <WalletAvatar address={demo.wallet} size={52} />
        <div className="flex min-w-0 flex-col gap-1">
          <h2 className="truncate font-heading text-xl font-bold tracking-tight">{demo.name}</h2>
          <p className="text-xs text-muted-foreground">{shortMint(demo.wallet)}</p>
        </div>
      </div>
      <div className="grid auto-rows-fr grid-cols-2 gap-3 lg:grid-cols-3">
        <StatTile icon={Wallet} label={t("portfolio")} value={figure((demo.nativeBalance ?? 0) + inTokens, "USD").main} hint={inTokens > 0 ? c("inTokens", { amount: fmt(inTokens, "USD") }) : undefined} />
        <StatTile icon={Target} label={pnlLabel(pnlView)} action={<PnlSwitch />} controls={<div className="h-5">{pnlView !== "unrealized" && <PnlToggle />}</div>} value={figure(pnl, "USD").main} tone={pnl === 0 ? undefined : pnl > 0 ? "good" : "bad"} />
        <StatTile icon={Layers} label={t("openPositions")} value={demo.view.length} href="/wallets?tab=trades" />
      </div>
    </section>
  );
}
