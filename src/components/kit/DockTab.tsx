"use client";

import { ChevronLeft } from "lucide-react";
import { useTranslations } from "next-intl";
import { createPortal } from "react-dom";
import { rightDock } from "@/lib/rightDock.ts";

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

/** Where a drag would land: shown while something is held at the right side. */
export function DockHint() {
  return createPortal(<div aria-hidden className="pointer-events-none fixed inset-y-0 right-0 z-[57] w-80 border-l border-dashed border-primary bg-primary/10" />, document.getElementById("app-layer") ?? document.body);
}
