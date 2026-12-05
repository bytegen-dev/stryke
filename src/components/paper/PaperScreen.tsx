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
 * The Demo screen: one demo account per wallet, $10,000 kept on Solana's test network for Spot (tokens on Solana and EVM chains) and Perps (leverage on Hyperliquid's
 * real markets), each trade approved in the wallet. The open tab is in the address (?tab=perps), so a link can open it.
 */
export function PaperScreen() {
  const params = useSearchParams();
  const router = useRouter();
  const path = usePathname();
  const tab: Tab = params.get("tab") === "perps" ? "perps" : "spot";
  /** The market search on the Perps tab, opened from the search button at the top. */
  const [searching, setSearching] = useState(false);
  /** The guide to demo trading: opens by itself the first time, and from "How it works". */
  const [guiding, setGuiding] = useState(false);
  /** Set when "Use another wallet" is pressed on the Perps tab: the Spot tab opens on the choice of wallet. */
  const [pickWallet, setPickWallet] = useState(false);
  const choose = (next: Tab) => {
    setPickWallet(false);
    router.replace(next === "spot" ? path : `${path}?tab=perps`, { scroll: false });
  };
  return (
    <div className="flex flex-col gap-8">
      <PageHeader title="Demo" guide={() => setGuiding(true)}>
        {tab === "spot" ? "Practice buying and selling with $10,000 of demo dollars,\nat the market's real prices." : "Trade perps with the same demo dollars,\nat Hyperliquid's real prices."}
      </PageHeader>
      <div className="flex flex-col gap-6">
        <Tabs<Tab> label="Spot or perps" value={tab} onChange={choose} tabs={[{ id: "spot", label: "Spot" }, { id: "perps", label: "Perps" }]} />
        {tab === "spot" ? (
          <PaperSearchButton className="w-full" />
        ) : (
          // The same search box as on Spot (PaperSearchButton): choosing a market opens the order for it.
          <button type="button" onClick={() => setSearching(true)} className="group cut-card pulse-hover inline-flex h-11 w-full max-w-full shrink-0 items-center gap-2 px-4 text-sm font-normal text-muted-foreground transition-colors [--cut:11px] hover:text-foreground">
            <Search className="size-4 transition-colors group-hover:text-primary" aria-hidden /> Search for a market or commodity
          </button>
        )}
        {tab === "spot" ? <PaperPanel startChoosing={pickWallet} /> : <PerpsPanel searching={searching} setSearching={setSearching} onChooseWallet={() => { setPickWallet(true); router.replace(path, { scroll: false }); }} />}
      </div>
      <PaperGuide open={guiding} setOpen={setGuiding} />
    </div>
  );
}
