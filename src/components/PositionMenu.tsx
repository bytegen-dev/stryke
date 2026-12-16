"use client";

import { ArrowLeftRight, ExternalLink, LogOut, MoreHorizontal } from "lucide-react";
import Link from "next/link";
import { useTranslations } from "next-intl";
import { useState } from "react";
import { ShareButton } from "@/components/PnlCardDialog";
import { Popover, PopoverContent, PopoverTrigger } from "@/components/ui/popover";

/**
 * The actions on a position row: the three dots (Trade, Sell, or open the token's page), then Share P&L beside them (off when there is no gain to show). Trade and Sell are off,
 * with a title that says why, when the wallet can't trade here (`whyNot`).
 */
export function PositionMenu({ name, href, onShare, onTrade, whyNot }: { name: string; href: string; /** Null when the position has no cost or no price to measure a gain by. */ onShare: (() => void) | null; /** Opens the trade dialog on a side. */ onTrade: (side: "buy" | "sell") => void; /** Why Trade and Sell are off, or null when they work. */ whyNot: string | null }) {
  const t = useTranslations("position");
  const tt = useTranslations("trades");
  const cm = useTranslations("common");
  const [open, setOpen] = useState(false);
  const item = "flex h-10 w-full items-center gap-2.5 px-2.5 text-left text-sm font-bold transition-colors hover:bg-secondary disabled:pointer-events-none disabled:opacity-40";
  const trade = (side: "buy" | "sell") => () => {
    setOpen(false);
    onTrade(side);
  };
  return (
    <span className="flex items-center gap-2">
      <Popover open={open} onOpenChange={setOpen}>
        <PopoverTrigger asChild>
          <button type="button" aria-label={tt("actionsFor", { name })} className="corners-diag corners-diag-edge grid size-9 shrink-0 place-items-center border border-border text-muted-foreground transition-colors hover:border-primary/50 hover:text-foreground">
            <MoreHorizontal className="size-4" aria-hidden />
          </button>
        </PopoverTrigger>
        <PopoverContent align="end" className="w-44 gap-0 rounded-none border border-border bg-card p-1 shadow-none ring-0">
          <span title={whyNot ?? undefined}>
            <button type="button" disabled={whyNot !== null} onClick={trade("buy")} className={item}>
              <ArrowLeftRight className="size-4 shrink-0" aria-hidden /> {tt("trade")}
            </button>
          </span>
          <span title={whyNot ?? undefined}>
            <button type="button" disabled={whyNot !== null} onClick={trade("sell")} className={item}>
              <LogOut className="size-4 shrink-0" aria-hidden /> {cm("sell")}
            </button>
          </span>
          <Link href={href} onClick={() => setOpen(false)} className={item}>
            <ExternalLink className="size-4 shrink-0" aria-hidden /> {t("openToken")}
          </Link>
        </PopoverContent>
      </Popover>
      <ShareButton disabled={!onShare} onClick={() => onShare?.()} />
    </span>
  );
}
