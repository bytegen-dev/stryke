"use client";

import { useState } from "react";
import { Tooltip, TooltipContent, TooltipProvider, TooltipTrigger } from "@/components/ui/tooltip";
import { cn } from "@/lib/utils";

/**
 * A few words with a tooltip: it opens on hover or focus, and a tap or click toggles it, so it works by touch too (the browser's own `title`
 * tooltip is slow to appear and never shows on a phone). The dotted underline says there is more to see.
 */
export function Hint({ text, children, className, oneLine = false, skipFocus = false, content }: { /** More than words in the tooltip, shown in place of `text`. */ content?: React.ReactNode; text: string; children: React.ReactNode; className?: string; /** Keeps it out of the tab order, for inside a dialog, which focuses its first tabbable element and would open the tooltip by itself. */ skipFocus?: boolean; /** Keeps the tooltip on one line (it is otherwise at most 16rem wide and wraps), for a short line that reads badly broken, such as a date range. It still stays inside the screen. */ oneLine?: boolean }) {
  const [open, setOpen] = useState(false);
  return (
    <TooltipProvider delayDuration={100}>
      <Tooltip open={open} onOpenChange={setOpen}>
        <TooltipTrigger asChild>
          <button
            type="button"
            tabIndex={skipFocus ? -1 : undefined}
            onClick={(e) => {
              e.preventDefault(); // stops the tooltip's own click-to-close, so a tap toggles it
              setOpen((o) => !o);
            }}
            className={cn("cursor-help underline decoration-muted-foreground/50 decoration-dotted underline-offset-4 focus-visible:ring-2 focus-visible:ring-ring focus-visible:outline-none", className)}
          >
            {children}
          </button>
        </TooltipTrigger>
        <TooltipContent side="top" className={oneLine ? "max-w-[calc(100vw-1.5rem)] whitespace-nowrap" : undefined}>
          {content ?? text}
        </TooltipContent>
      </Tooltip>
    </TooltipProvider>
  );
}
