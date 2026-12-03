"use client";

import { ExternalLink, MoreHorizontal, Upload } from "lucide-react";
import Link from "next/link";
import { useState } from "react";
import { Popover, PopoverContent, PopoverTrigger } from "@/components/ui/popover";

/** The three dots on a position row: share its P&L card (off when there is no gain to show), or open the token's page. */
export function PositionMenu({ name, href, onShare }: { name: string; href: string; /** Null when the position has no cost or no price to measure a gain by. */ onShare: (() => void) | null }) {
  const [open, setOpen] = useState(false);
  const item = "flex h-10 w-full items-center gap-2.5 px-2.5 text-left text-sm font-bold transition-colors hover:bg-secondary disabled:pointer-events-none disabled:opacity-40";
  return (
    <Popover open={open} onOpenChange={setOpen}>
      <PopoverTrigger asChild>
        <button type="button" aria-label={`Actions for ${name}`} className="grid size-9 shrink-0 place-items-center border border-border text-muted-foreground transition-colors hover:border-primary/50 hover:text-foreground">
          <MoreHorizontal className="size-4" aria-hidden />
        </button>
      </PopoverTrigger>
      <PopoverContent align="end" className="w-44 gap-0 rounded-none border border-border bg-card p-1 shadow-none ring-0">
        <button type="button" disabled={!onShare} title={onShare ? undefined : "No gain to share yet"} onClick={() => { setOpen(false); onShare?.(); }} className={item}>
          <Upload className="size-4 shrink-0" aria-hidden /> Share P&amp;L
        </button>
        <Link href={href} onClick={() => setOpen(false)} className={item}>
          <ExternalLink className="size-4 shrink-0" aria-hidden /> Open token
        </Link>
      </PopoverContent>
    </Popover>
  );
}
