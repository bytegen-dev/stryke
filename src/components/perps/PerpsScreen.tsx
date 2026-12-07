"use client";

import { useTranslations } from "next-intl";

import { useState } from "react";
import { CopyTrading } from "@/components/perps/CopyTrading";
import { LivePerpsPanel } from "@/components/perps/LivePerpsPanel";
import { PerpsGuide } from "@/components/perps/PerpsGuide";
import { useLivePerps } from "@/components/perps/useLivePerps";
import { PageHeader } from "@/components/shell/PageHeader";
import type { Trader } from "@/lib/perps/traders.ts";

/** The Perps screen: live perps on Hyperliquid from one of the person's EVM wallets, with its guide (first visit, and "How it works"). */
export function PerpsScreen() {
  const t = useTranslations("pages");
  const nav = useTranslations("nav");
  const live = useLivePerps();
  const [searching, setSearching] = useState(false);
  const [guiding, setGuiding] = useState(false);
  const [picked, setPicked] = useState<Trader | null>(null);
  return (
    <div className="flex flex-col gap-8">
      <PageHeader
        title={nav("perps")}
        guide={() => setGuiding(true)}
      >
        {t("perpsIntro")}
      </PageHeader>
      <LivePerpsPanel live={live} searching={searching} setSearching={setSearching} onPickTrader={setPicked} />
      <CopyTrading mode="live" wallet={live.wallet ?? undefined} ready={live.ready} openTrader={picked} onTraderClosed={() => setPicked(null)} />
      <PerpsGuide open={guiding} setOpen={setGuiding} />
    </div>
  );
}
