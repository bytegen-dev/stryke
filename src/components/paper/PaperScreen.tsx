"use client";

import { Plus } from "lucide-react";
import { usePathname, useRouter, useSearchParams } from "next/navigation";
import { useState } from "react";
import { Tabs } from "@/components/kit/Tabs";
import { PaperPanel } from "@/components/paper/PaperPanel";
import { PaperSearchButton } from "@/components/paper/PaperSearchButton";
import { PerpsPanel } from "@/components/perps/PerpsPanel";
import { PageHeader } from "@/components/shell/PageHeader";
import { DOC_PAGES } from "@/lib/links.ts";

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
  /** The order dialog on the Perps tab, opened from the button at the top. */
  const [ordering, setOrdering] = useState(false);
  const choose = (next: Tab) => router.replace(next === "spot" ? path : `${path}?tab=perps`, { scroll: false });
  return (
    <div className="flex flex-col gap-8">
      <PageHeader title="Paper trading" action={
          tab === "spot" ? (
            <PaperSearchButton />
          ) : (
            <button type="button" onClick={() => setOrdering(true)} className="cut-btn cut-btn-solid inline-flex h-11 shrink-0 items-center gap-2 px-6 text-sm font-bold">
              <Plus className="size-4" aria-hidden /> Open a position
            </button>
          )
        } learnMore={DOC_PAGES.paper}>
        {tab === "spot" ? "Practice buying and selling with paper SOL,\nat the market's real prices." : "Practice longs and shorts with leverage and paper USDC,\non Hyperliquid's real markets."}
      </PageHeader>
      <div className="flex flex-col gap-6">
        <Tabs<Tab> label="Spot or perps" value={tab} onChange={choose} tabs={[{ id: "spot", label: "Spot" }, { id: "perps", label: "Perps" }]} />
        {tab === "spot" ? <PaperPanel /> : <PerpsPanel ordering={ordering} setOrdering={setOrdering} />}
      </div>
    </div>
  );
}
