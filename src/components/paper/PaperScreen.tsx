"use client";

import { useTranslations } from "next-intl";

import { Search } from "lucide-react";
import { usePathname, useRouter, useSearchParams } from "next/navigation";
import { useState } from "react";
import { Tabs } from "@/components/kit/Tabs";
import { DemoAlertsBanner } from "@/components/paper/DemoAlertsBanner";
import { PaperGuide } from "@/components/paper/PaperGuide";
import { PaperPanel } from "@/components/paper/PaperPanel";
import { PaperSearchButton } from "@/components/paper/PaperSearchButton";
import { PerpsPanel } from "@/components/perps/PerpsPanel";
import { PageHeader } from "@/components/shell/PageHeader";

type Tab = "spot" | "perps";

/**
 * The Demo screen: one demo account per wallet, $10,000 kept on Solana's test network for Spot (tokens on Solana and EVM chains) and Perps (leverage on Hyperliquid's
 * real markets), each trade approved in the wallet. The open tab is in the address (?tab=perps), so a link can open it.
 */
export function PaperScreen() {
  const t = useTranslations("pages");
  const nav = useTranslations("nav");
  const params = useSearchParams();
  const router = useRouter();
  const path = usePathname();
  const tab: Tab = params.get("tab") === "perps" ? "perps" : "spot";
  /** The market search on the Perps tab, opened from the search button at the top. */
  const [searching, setSearching] = useState(false);
  /** The guide to demo trading: opens by itself the first time, and from "How it works". */
  const [guiding, setGuiding] = useState(false);
  const choose = (next: Tab) => router.replace(next === "spot" ? path : `${path}?tab=perps`, { scroll: false });
  return (
    <div className="flex flex-col gap-8">
      <PageHeader title={nav("demo")} guide={() => setGuiding(true)}>
        {t("demoIntro")}
      </PageHeader>
      <div className="flex flex-col gap-6">
        <DemoAlertsBanner tab={tab} />
        <Tabs<Tab> label={t("spotOrPerps")} value={tab} onChange={choose} tabs={[{ id: "spot", label: t("spot") }, { id: "perps", label: nav("perps") }]} />
        {tab === "spot" ? (
          <PaperSearchButton className="w-full sm:max-w-md" />
        ) : (
          // The same search box as on Spot (PaperSearchButton): choosing a market opens the order for it.
          <button type="button" onClick={() => setSearching(true)} className="group cut-card pulse-hover inline-flex h-11 w-full max-w-full shrink-0 items-center gap-2 px-4 text-sm font-normal text-muted-foreground transition-colors [--cut:11px] hover:text-foreground sm:max-w-md">
            <Search className="size-4 transition-colors group-hover:text-primary" aria-hidden /> {t("searchMarketOrCommodity")}
          </button>
        )}
        {tab === "spot" ? <PaperPanel /> : <PerpsPanel searching={searching} setSearching={setSearching} />}
      </div>
      <PaperGuide open={guiding} setOpen={setGuiding} />
    </div>
  );
}
