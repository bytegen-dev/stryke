"use client";

import { Dialog, DialogContent, DialogTitle } from "@/components/ui/dialog";

/**
 * A dialog with a title: Replay's own dialog (ui/dialog), so its cut corners and edge are drawn the way Replay draws them and a tall one scrolls inside without a bar.
 * `onClose` is told when it closes, whichever way it did (the X, Escape or a click outside).
 */
export function Modal({ open, onClose, title, children, className }: { open: boolean; onClose: () => void; title: string; children: React.ReactNode; className?: string }) {
  return (
    <Dialog open={open} onOpenChange={(o) => !o && onClose()}>
      <DialogContent className={className} aria-describedby={undefined}>
        <DialogTitle className="pr-8 font-heading text-2xl font-medium tracking-tight">{title}</DialogTitle>
        {children}
      </DialogContent>
    </Dialog>
  );
}
