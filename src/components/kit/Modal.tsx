"use client";

import { useTranslations } from "next-intl";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { LineChart } from "lucide-react";
import { Dialog, DialogContent, DialogTitle } from "@/components/ui/dialog";

/**
 * A dialog with a title: Replay's own dialog (ui/dialog), so its cut corners and edge are drawn the way Replay draws them and a tall one scrolls inside without a bar.
 * `onClose` is told when it closes, whichever way it did (the X, Escape or a click outside). `chartHref` adds a quiet link under the title ("View token", or `chartLabel`: "View asset" for a perps market), to the page that
 * shows the chart of what is being traded; it is left out when the person is already on that page.
 */
export function Modal({ open, onClose, title, children, className, chartHref, chartLabel, footer, header }: { /** Pinned at the top in place of the visible title (which is then kept for screen readers only). */ header?: React.ReactNode; footer?: React.ReactNode; open: boolean; onClose: () => void; title: string; children: React.ReactNode; className?: string; chartHref?: string | null; chartLabel?: string }) {
  const cm = useTranslations("common");
  const pathname = usePathname();
  const here = chartHref ? decodeURIComponent(chartHref.split("?")[0]) === decodeURIComponent(pathname) : false;
  return (
    <Dialog open={open} onOpenChange={(o) => !o && onClose()}>
      <DialogContent className={className} footer={footer} header={header} aria-describedby={undefined}>
        <DialogTitle className={header ? "sr-only" : "pr-8 font-heading text-2xl font-medium tracking-tight"}>{title}</DialogTitle>
        {chartHref && !here && (
          <Link href={chartHref} onClick={onClose} className="-mt-2 inline-flex w-fit items-center gap-1.5 whitespace-nowrap text-sm text-muted-foreground underline underline-offset-4 transition-colors hover:text-foreground">
            <LineChart className="size-4" aria-hidden /> {chartLabel ?? cm("viewToken")}
          </Link>
        )}
        {children}
      </DialogContent>
    </Dialog>
  );
}
