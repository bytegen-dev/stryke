"use client";

import { Search } from "lucide-react";
import { useState } from "react";
import { PaperSearchDialog } from "@/components/paper/PaperSearch";

/** The button at the top of the paper trading screen that opens the token search: choosing a token opens its paper trading page. */
export function PaperSearchButton() {
  const [open, setOpen] = useState(false);
  return (
    <>
      <button type="button" onClick={() => setOpen(true)} className="inline-flex h-11 max-w-full shrink-0 items-center gap-2 border border-border px-4 text-sm font-normal text-muted-foreground transition-colors hover:border-primary/50 hover:text-foreground">
        <Search className="size-4 text-primary" aria-hidden /> Search for a ticker or contract address
      </button>
      <PaperSearchDialog open={open} onClose={() => setOpen(false)} />
    </>
  );
}
