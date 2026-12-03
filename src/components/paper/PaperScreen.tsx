"use client";

import { Search } from "lucide-react";
import { usePathname, useRouter, useSearchParams } from "next/navigation";
import { useState } from "react";
import { Tabs } from "@/components/kit/Tabs";
import { PaperGuide } from "@/components/paper/PaperGuide";
import { PaperPanel } from "@/components/paper/PaperPanel";
import { PaperSearchButton } from "@/components/paper/PaperSearchButton";
import { PerpsPanel } from "@/components/perps/PerpsPanel";
import { PageHeader } from "@/components/shell/PageHeader";

type Tab = "spot" | "perps";

/**
 * The Paper trading screen: Spot (paper SOL on Solana's test network, each trade approved in a wallet) and Perps (paper USDC with leverage on Hyperliquid's real markets,
 * kept on this server). The open tab is in the address (?tab=perps), so a link can open it.
 */
export function PaperScreen() {
  const params = useSearchParams();
  const router = useRouter();
  const path = usePathname();
  const tab: Tab = params.get("tab") === "perps" ? "perps" : "spot";
  /** The market search on the Perps tab, opened from the search button at the top. */
  const [searching, setSearching] = useState(false);
  /** The guide to paper trading: opens by itself the first time, and from "How it works". */
  const [guiding, setGuiding] = useState(false);
  const choose = (next: Tab) => router.replace(next === "spot" ? path : `${path}?tab=perps`, { scroll: false });
  return (
    <div className="flex flex-col gap-8">
      <PageHeader title="Paper trading" action={
          tab === "spot" ? (
            <PaperSearchButton />
          ) : (
            // The same search box as on Spot (PaperSearchButton): choosing a market opens the order for it.
            <button type="button" onClick={() => setSearching(true)} className="group cut-card pulse-hover inline-flex h-11 max-w-full shrink-0 items-center gap-2 px-4 text-sm font-normal text-muted-foreground transition-colors [--cut:11px] hover:text-foreground">
              <Search className="size-4 transition-colors group-hover:text-primary" aria-hidden /> Search for a market or commodity
            </button>
          )
        } guide={() => setGuiding(true)}>
        {tab === "spot" ? "Practice buying and selling with paper SOL,\nat the market's real prices." : "Trade perps with paper money,\nat Hyperliquid's real prices."}
      </PageHeader>
      <div className="flex flex-col gap-6">
        <Tabs<Tab> label="Spot or perps" value={tab} onChange={choose} tabs={[{ id: "spot", label: "Spot" }, { id: "perps", label: "Perps" }]} />
        {tab === "spot" ? <PaperPanel /> : <PerpsPanel searching={searching} setSearching={setSearching} />}
      </div>
      <PaperGuide open={guiding} setOpen={setGuiding} />
    </div>
  );
}
