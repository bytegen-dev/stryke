"use client";

import { useTranslations } from "next-intl";

import { Search, Settings } from "lucide-react";
import { usePathname, useRouter, useSearchParams } from "next/navigation";
import { useState } from "react";
import { Tabs } from "@/components/kit/Tabs";
import { DemoAlertsBanner } from "@/components/paper/DemoAlertsBanner";
import { PredictGuide } from "@/components/predict/PredictGuide";
import { PredictPractice } from "@/components/predict/PredictPractice";
import { PaperGuide } from "@/components/paper/PaperGuide";
import { PaperPanel } from "@/components/paper/PaperPanel";
import { PaperSearchButton } from "@/components/paper/PaperSearchButton";
import { PerpsSettingsDialog } from "@/components/perps/PerpsSettingsDialog";
import { PerpsPanel } from "@/components/perps/PerpsPanel";
import { PageHeader } from "@/components/shell/PageHeader";

type Tab = "spot" | "perps" | "predict";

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
  const tab: Tab = params.get("tab") === "perps" ? "perps" : params.get("tab") === "predict" ? "predict" : "spot";
  /** The market search on the Perps tab, opened from the search button at the top. */
  const [searching, setSearching] = useState(false);
  /** The guide to demo trading: opens by itself the first time, and from "How it works". */
  const [guiding, setGuiding] = useState(false);
  /** The Predict guide, which opens by itself the first time the Predict tab is open. */
  const [predictGuiding, setPredictGuiding] = useState(false);
  const [settingsOpen, setSettingsOpen] = useState(false);
  const perps = useTranslations("perps");
  const choose = (next: Tab) => router.replace(next === "spot" ? path : `${path}?tab=${next}`, { scroll: false });
  return (
    <div className="flex flex-col gap-8">
      <PageHeader title={nav("demo")} guide={() => (tab === "predict" ? setPredictGuiding(true) : setGuiding(true))}>
        {t("demoIntro")}
      </PageHeader>
      <div className="flex flex-col gap-6">
        {tab !== "predict" && <DemoAlertsBanner tab={tab} />}
        <Tabs<Tab> label={t("spotOrPerps")} value={tab} onChange={choose} tabs={[{ id: "spot", label: t("spot") }, { id: "perps", label: nav("perps") }, { id: "predict", label: nav("predict") }]} />
        {tab === "spot" ? (
          <PaperSearchButton className="w-full sm:max-w-md" />
        ) : tab === "predict" ? null : (
          // The same search box as on Spot (PaperSearchButton): choosing a market opens the order for it. Perps settings sit at the right of the same row.
          <div className="flex items-center justify-between gap-3">
            <div className="relative min-w-0 flex-1 sm:max-w-md">
              <button type="button" onClick={() => setSearching(true)} className="group cut-card pulse-hover inline-flex h-11 w-full items-center gap-2 pl-5 pr-14 text-sm font-normal text-muted-foreground transition-colors [--cut:11px] hover:text-foreground sm:pr-4">
                <Search className="size-4 shrink-0 transition-colors group-hover:text-primary" aria-hidden /> <span className="truncate">{perps("searchBoth")}</span>
              </button>
              {/* On a phone the settings button sits inside the search box, at its right end. */}
              <button type="button" onClick={() => setSettingsOpen(true)} aria-label={perps("settingsOpen")} className="group absolute top-1.5 right-3 z-10 grid size-8 place-items-center text-muted-foreground transition-colors hover:text-foreground sm:hidden">
                <Settings className="size-4 transition-transform duration-300 group-hover:rotate-90" aria-hidden />
              </button>
            </div>
            <button type="button" onClick={() => setSettingsOpen(true)} aria-label={perps("settingsOpen")} className="group hidden h-10 shrink-0 items-center gap-2 border border-border px-3 text-sm font-bold transition-colors hover:border-primary/50 sm:inline-flex">
              <Settings className="size-4 transition-transform duration-300 group-hover:rotate-90" aria-hidden /> {perps("options")}
            </button>
          </div>
        )}
        {tab === "spot" ? <PaperPanel /> : tab === "perps" ? <PerpsPanel searching={searching} setSearching={setSearching} /> : <PredictPractice />}
      </div>
      <PerpsSettingsDialog open={settingsOpen} onClose={() => setSettingsOpen(false)} mode="demo" />
      <PaperGuide open={guiding} setOpen={setGuiding} />
      <PredictGuide open={predictGuiding} setOpen={setPredictGuiding} auto={tab === "predict"} />
    </div>
  );
}
