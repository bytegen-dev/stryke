"use client";

import { Search } from "lucide-react";
import { useTranslations } from "next-intl";
import { useState } from "react";
import { PaperSearchDialog } from "@/components/paper/PaperSearch";

/** The button at the top of the paper trading screen that opens the token search: choosing a token opens its paper trading page. */
export function PaperSearchButton({ className = "" }: { className?: string }) {
  const t = useTranslations("demo");
  const [open, setOpen] = useState(false);
  return (
    <>
      <button type="button" onClick={() => setOpen(true)} className={`group cut-card pulse-hover inline-flex h-11 max-w-full shrink-0 items-center gap-2 pl-5 pr-4 text-sm font-normal text-muted-foreground transition-colors [--cut:11px] hover:text-foreground ${className}`}>
        <Search className="size-4 shrink-0 transition-colors group-hover:text-primary" aria-hidden /> <span className="truncate">{t("searchPrompt")}</span>
      </button>
      <PaperSearchDialog open={open} onClose={() => setOpen(false)} />
    </>
  );
}
