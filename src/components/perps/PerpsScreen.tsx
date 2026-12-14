"use client";

import { useDemoMode } from "@/components/demo/demoMode";
import { FlaskConical } from "lucide-react";
import Link from "next/link";
import { useTranslations } from "next-intl";
import { EmptyState, Section } from "@/components/kit/kit";

import { useState } from "react";
import { CopyTrading } from "@/components/perps/CopyTrading";
import { LivePerpsPanel } from "@/components/perps/LivePerpsPanel";
import { StrikeLive } from "@/components/perps/StrikeLive";
import { JupiterLivePanel } from "@/components/perps/JupiterLivePanel";
import { usePerpProvider } from "@/components/perps/usePerpProvider";
import { PerpsGuide } from "@/components/perps/PerpsGuide";
import { useLivePerps } from "@/components/perps/useLivePerps";
import { PageHeader } from "@/components/shell/PageHeader";
import type { Trader } from "@/lib/perps/traders.ts";

/** The Perps screen: live perps on the chosen provider (Jupiter, from a Solana wallet, or Hyperliquid, from an EVM one), with its guide (first visit, and "How it works"). */
export function PerpsScreen() {
  const t = useTranslations("pages");
  const nav = useTranslations("nav");
  const chosen = usePerpProvider().provider;
  // The demo trades Jupiter's markets.
  const provider = useDemoMode() ? "jupiter" : chosen;
  const [guiding, setGuiding] = useState(false);
  const [searching, setSearching] = useState(false);
  return (
    <div className="flex flex-col gap-8">
      <PageHeader
        title={nav("perps")}
        guide={() => setGuiding(true)}
      >
        {provider === "jupiter" ? t("perpsIntroJup") : provider === "strike" ? t("perpsIntroStrike") : t("perpsIntro")}
      </PageHeader>
      {provider === "jupiter" ? <JupiterLivePanel searching={searching} setSearching={setSearching} /> : provider === "strike" ? <StrikeLive /> : provider === "phoenix" ? <PhoenixLive /> : <HyperliquidLive searching={searching} setSearching={setSearching} />}
      <PerpsGuide open={guiding} setOpen={setGuiding} />
    </div>
  );
}

/** Phoenix is demo-only for now: its markets are traded from the Demo screen, and live trading comes later. */
function PhoenixLive() {
  const t = useTranslations("perps");
  return (
    <Section title={t("phoenixLiveTitle")} icon={FlaskConical}>
      <EmptyState icon={FlaskConical} title={t("phoenixLiveTitle")} action={<Link href="/demo?tab=perps" className="inline-flex h-11 items-center px-1 text-sm font-bold underline underline-offset-4 hover:text-primary">{t("phoenixLiveAction")}</Link>}>
        {t("phoenixLiveText")}
      </EmptyState>
    </Section>
  );
}

function HyperliquidLive({ searching, setSearching }: { searching: boolean; setSearching: (on: boolean) => void }) {
  const live = useLivePerps();
  const [picked, setPicked] = useState<Trader | null>(null);
  return (
    <>
      <LivePerpsPanel live={live} searching={searching} setSearching={setSearching} onPickTrader={setPicked} />
      <CopyTrading mode="live" wallet={live.wallet ?? undefined} ready={live.ready} openTrader={picked} onTraderClosed={() => setPicked(null)} />
    </>
  );
}
