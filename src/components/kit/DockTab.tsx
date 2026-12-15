"use client";

import { ChevronLeft, ChevronsRight } from "lucide-react";
import { useTranslations } from "next-intl";
import { createPortal } from "react-dom";
import { cn } from "@/lib/utils";
import { DOCK_BAR, rightDock, useRightDock } from "@/lib/rightDock.ts";

/** The small tab at the right edge that brings the folded sidebar back. */
export function DockTab() {
  const tc = useTranslations("chat");
  return createPortal(
    <button type="button" onClick={() => rightDock.setFolded(false)} aria-label={tc("openSidebar")} title={tc("sidebarTip")} className="fixed top-1/2 right-0 z-[58] grid h-14 w-6 -translate-y-1/2 place-items-center border border-r-0 border-border bg-card text-muted-foreground transition-colors hover:border-primary/50 hover:text-foreground">
      <ChevronLeft className="size-4" aria-hidden />
    </button>,
    document.getElementById("app-layer") ?? document.body,
  );
}

/** The bar across the top of the sidebar: folds all of it away. */
export function DockBar() {
  const tc = useTranslations("chat");
  const { width, folded } = useRightDock();
  return createPortal(
    <div data-docked style={{ width, height: DOCK_BAR }} className={cn("fixed top-0 right-0 z-[58] flex items-center justify-between border-b border-l border-border bg-card/45 pr-2 pl-3 backdrop-blur-xl backdrop-saturate-150 transition-transform duration-300 ease-[cubic-bezier(0.16,1,0.3,1)] motion-reduce:transition-none", folded && "translate-x-full")}>
      <span className="text-xs text-muted-foreground">{tc("sidebar")}</span>
      <button type="button" onClick={() => rightDock.setFolded(true)} aria-label={tc("fold")} title={tc("foldTip")} className="grid size-7 place-items-center text-muted-foreground transition-colors hover:text-foreground">
        <ChevronsRight className="size-4" aria-hidden />
      </button>
    </div>,
    document.getElementById("app-layer") ?? document.body,
  );
}

/** Where a drag would land: shown while something is held at the right side. */
export function DockHint() {
  return createPortal(<div aria-hidden className="pointer-events-none fixed inset-y-0 right-0 z-[57] w-80 border-l border-dashed border-primary bg-primary/10" />, document.getElementById("app-layer") ?? document.body);
}
