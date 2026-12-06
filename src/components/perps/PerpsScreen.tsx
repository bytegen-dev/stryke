"use client";

import { useTranslations } from "next-intl";

import { Search } from "lucide-react";
import { useState } from "react";
import { LivePerpsPanel } from "@/components/perps/LivePerpsPanel";
import { PerpsGuide } from "@/components/perps/PerpsGuide";
import { useLivePerps } from "@/components/perps/useLivePerps";
import { PageHeader } from "@/components/shell/PageHeader";

/** The Perps screen: live perps on Hyperliquid from one of the person's EVM wallets, with its guide (first visit, and "How it works"). */
export function PerpsScreen() {
  const t = useTranslations("pages");
  const nav = useTranslations("nav");
  const live = useLivePerps();
  const [searching, setSearching] = useState(false);
  const [guiding, setGuiding] = useState(false);
  const canSearch = live.ready && !!live.markets;
  return (
    <div className="flex flex-col gap-8">
      <PageHeader
        title={nav("perps")}
        action={
          canSearch && (
            // The same search box as Paper trading's: choosing a market opens the order for it.
            <button type="button" onClick={() => setSearching(true)} className="group cut-card pulse-hover inline-flex h-11 max-w-full shrink-0 items-center gap-2 px-4 text-sm font-normal text-muted-foreground transition-colors [--cut:11px] hover:text-foreground">
              <Search className="size-4 transition-colors group-hover:text-primary" aria-hidden /> {t("searchMarket")}
            </button>
          )
        }
        guide={() => setGuiding(true)}
      >
        {t("perpsIntro")}
      </PageHeader>
      <LivePerpsPanel live={live} searching={searching} setSearching={setSearching} />
      <PerpsGuide open={guiding} setOpen={setGuiding} />
    </div>
  );
}
