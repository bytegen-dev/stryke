"use client";

import { ChevronLeft, ChevronsRight } from "lucide-react";
import { useTranslations } from "next-intl";
import { useEffect, useRef } from "react";
import { createPortal } from "react-dom";
import { cn } from "@/lib/utils";
import { DOCK_BAR, DOCK_MOTION, PUSH_PAGE_FROM, rightDock, useRightDock } from "@/lib/rightDock.ts";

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

/**
 * The sidebar itself: one surface down the right side, with the control for all of it in a bar across the top and the handle for its width on its edge. Chats and
 * widgets lie on it, each in its own slice and with no background or border of its own.
 */
export function DockPanel() {
  const tc = useTranslations("chat");
  const { width, folded } = useRightDock();
  const from = useRef<{ x: number; w: number; moved: boolean } | null>(null);
  const end = () => {
    from.current = null;
    delete document.documentElement.dataset.dockDrag;
  };

  // Over the page (not pushing it), the panel folds away once the pointer or the focus that was on it has left it. A menu or dialog of its own counts as being on it.
  useEffect(() => {
    if (folded) return;
    let on = false;
    let timer: ReturnType<typeof setTimeout> | undefined;
    const inside = (t: EventTarget | null) => t instanceof Element && t.closest("[data-docked], [data-radix-popper-content-wrapper], [role=dialog]:not([data-docked])") !== null;
    const see = (e: Event) => {
      if (inside(e.target)) {
        on = true;
        clearTimeout(timer);
        timer = undefined;
        return;
      }
      // A button held down is something being dragged, which may be on its way in.
      if (!on || timer || (e instanceof PointerEvent && e.buttons > 0) || window.innerWidth - width >= PUSH_PAGE_FROM) return;
      timer = setTimeout(() => {
        timer = undefined;
        if (document.activeElement?.closest("[data-docked]")) return;
        on = false;
        rightDock.setFolded(true);
      }, 700);
    };
    document.addEventListener("pointerover", see);
    document.addEventListener("focusin", see);
    return () => {
      clearTimeout(timer);
      document.removeEventListener("pointerover", see);
      document.removeEventListener("focusin", see);
    };
  }, [folded, width]);

  return createPortal(
    <>
      <div data-docked style={{ width, translate: folded ? "100%" : undefined }} className={cn("fixed inset-y-0 right-0 z-[57] border-l border-border bg-card/45 backdrop-blur-xl backdrop-saturate-150", DOCK_MOTION)}>
        <div style={{ height: DOCK_BAR }} className="flex items-center justify-between border-b border-border pr-2 pl-3">
          <span className="text-xs text-muted-foreground">{tc("panel")}</span>
          <button type="button" onClick={() => rightDock.setFolded(true)} aria-label={tc("fold")} title={tc("foldTip")} className="grid size-7 place-items-center text-muted-foreground transition-colors hover:text-foreground">
            <ChevronsRight className="size-4" aria-hidden />
          </button>
        </div>
      </div>
      {!folded && (
        // Over everything in the panel. Dragged it sets the width; pressed without moving it folds the panel.
        <div
          aria-hidden
          data-docked
          style={{ right: width - 4 }}
          className="fixed inset-y-0 z-[59] w-2 cursor-col-resize touch-none transition-colors hover:bg-primary/40 active:bg-primary/60"
          onPointerDown={(e) => {
            if (e.button !== 0) return;
            e.preventDefault();
            from.current = { x: e.clientX, w: width, moved: false };
            document.documentElement.dataset.dockDrag = "";
            e.currentTarget.setPointerCapture?.(e.pointerId);
          }}
          onPointerMove={(e) => {
            const d = from.current;
            if (!d) return;
            if (Math.abs(e.clientX - d.x) > 3) d.moved = true;
            if (d.moved) rightDock.setWidth(d.w + d.x - e.clientX, false);
          }}
          onPointerUp={(e) => {
            const d = from.current;
            if (!d) return;
            if (d.moved) rightDock.setWidth(d.w + d.x - e.clientX);
            else rightDock.setFolded(true);
            end();
          }}
          onPointerCancel={end}
        />
      )}
    </>,
    document.getElementById("app-layer") ?? document.body,
  );
}

/** Where a drag would land: shown while something is held at the right side. */
export function DockHint() {
  return createPortal(<div aria-hidden className="pointer-events-none fixed inset-y-0 right-0 z-[57] w-80 border-l border-dashed border-primary bg-primary/10" />, document.getElementById("app-layer") ?? document.body);
}
