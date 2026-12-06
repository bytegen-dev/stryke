"use client";

import { Check, ChevronDown, Layers } from "lucide-react";
import { useTranslations } from "next-intl";
import { useState } from "react";
import { ChainIcon } from "@/components/kit/ChainIcon";
import { Popover, PopoverContent, PopoverTrigger } from "@/components/ui/popover";
import { CHAINS, LIVE_CHAINS, type ChainId } from "@/lib/chain/chains.ts";
import { isDemoChain } from "@/lib/paper/book.ts";
import { cn } from "@/lib/utils";

/** The chains a token search covers: the ones the demo trades, in the order the app offers them. */
export const SEARCH_CHAINS: ChainId[] = LIVE_CHAINS.filter((c) => isDemoChain(c.id)).map((c) => c.id);

export type ChainChoice = ChainId | "all";

/** A button that opens a short list of chains (and "All chains") to look on, shown as the chosen chain's logo and name. The list closes when one is picked. */
export function ChainFilter({ value, onChange, className }: { value: ChainChoice; onChange: (next: ChainChoice) => void; className?: string }) {
  const [open, setOpen] = useState(false);
  const cm = useTranslations("common");
  const label = value === "all" ? cm("allChains") : CHAINS[value].label;
  const mark = (id: ChainChoice) => (id === "all" ? <Layers className="size-4 text-muted-foreground" aria-hidden /> : <ChainIcon chain={id} className="size-4" />);
  return (
    <Popover open={open} onOpenChange={setOpen}>
      <PopoverTrigger asChild>
        <button type="button" aria-label={cm("chainLabel", { name: label })} className={cn("flex h-11 shrink-0 items-center gap-2 border border-input px-3 text-sm font-bold transition-colors hover:border-primary/50 data-[state=open]:border-primary/50", className)}>
          {mark(value)}
          <span className="hidden whitespace-nowrap sm:inline">{label}</span>
          <ChevronDown className="size-4 text-muted-foreground" aria-hidden />
        </button>
      </PopoverTrigger>
      <PopoverContent align="end" className="w-56 gap-0 rounded-none p-1">
        {(["all", ...SEARCH_CHAINS] as ChainChoice[]).map((id) => (
          <button key={id} type="button" onClick={() => { onChange(id); setOpen(false); }} className="flex h-10 items-center gap-2.5 px-3 text-left text-sm font-bold transition-colors hover:bg-primary/10">
            {mark(id)}
            <span className="flex-1">{id === "all" ? cm("allChains") : CHAINS[id].label}</span>
            {value === id && <Check className="size-4 text-primary" aria-hidden />}
          </button>
        ))}
      </PopoverContent>
    </Popover>
  );
}
