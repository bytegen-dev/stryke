"use client";

import { Check, Copy, Download, Share2 } from "lucide-react";
import { useEffect, useRef, useState } from "react";
import { Modal } from "@/components/kit/Modal";
import { Skeleton } from "@/components/ui/skeleton";
import { CARD_H, CARD_W, drawPnlCard, type PnlCardData } from "@/lib/pnlCard.ts";
import { cn } from "@/lib/utils";

/** The icon button that opens a P&L card. Off, with a title that says why, when there is no gain to show (a token received free, or with no price). */
export function ShareButton({ onClick, disabled, label = "Share P&L", className }: { onClick: () => void; disabled?: boolean; label?: string; className?: string }) {
  return (
    <button
      type="button"
      onClick={onClick}
      disabled={disabled}
      aria-label={label}
      title={disabled ? "No gain to share yet: it needs a cost and a price" : label}
      className={cn("grid size-9 shrink-0 place-items-center border border-border text-muted-foreground transition-colors hover:border-primary/50 hover:text-foreground disabled:pointer-events-none disabled:opacity-40", className)}
    >
      <Share2 className="size-4" aria-hidden />
    </button>
  );
}

/**
 * A card with one trade's profit or loss, drawn as a picture the person can save or copy to share. The picture shown is the one that is saved: it is drawn once on a canvas, and
 * the preview, the download and the copy all come from it. Pictures the browser may not read (some token logos) are left out and a letter stands in.
 */
export function PnlCardDialog({ card, onClose }: { card: PnlCardData | null; onClose: () => void }) {
  return (
    <Modal open={card !== null} onClose={onClose} title="Share your P&L" className="sm:max-w-2xl">
      {card && <CardBody key={`${card.mint}-${card.kind}-${card.closedAt ?? ""}-${card.pct}`} card={card} onClose={onClose} />}
    </Modal>
  );
}

function CardBody({ card, onClose }: { card: PnlCardData; onClose: () => void }) {
  const canvas = useRef<HTMLCanvasElement | null>(null);
  const [src, setSrc] = useState<string | null>(null);
  const [failed, setFailed] = useState(false);
  const [copied, setCopied] = useState(false);
  const [note, setNote] = useState<string | null>(null);

  useEffect(() => {
    let alive = true;
    const el = document.createElement("canvas");
    canvas.current = el;
    void drawPnlCard(el, card).then(
      () => alive && setSrc(el.toDataURL("image/png")),
      () => alive && setFailed(true),
    );
    return () => {
      alive = false;
    };
  }, [card]);

  const blob = () => new Promise<Blob | null>((resolve) => canvas.current?.toBlob(resolve, "image/png") ?? resolve(null));

  const download = async () => {
    const b = await blob();
    if (!b) return setNote("The picture couldn't be made. Try again.");
    const url = URL.createObjectURL(b);
    const a = document.createElement("a");
    a.href = url;
    a.download = `replay-pnl-${card.symbol.toLowerCase().replace(/[^a-z0-9]+/g, "-") || "token"}.png`;
    a.click();
    setTimeout(() => URL.revokeObjectURL(url), 2000);
  };

  const copy = async () => {
    setNote(null);
    try {
      const b = await blob();
      if (!b || !navigator.clipboard || typeof ClipboardItem === "undefined") throw new Error("unsupported");
      await navigator.clipboard.write([new ClipboardItem({ "image/png": b })]);
      setCopied(true);
      setTimeout(() => setCopied(false), 1800);
    } catch {
      setNote("Your browser can't copy the picture. Download it instead.");
    }
  };

  return (
    <div className="flex flex-col gap-4">
      <div className="w-full border border-border" style={{ aspectRatio: `${CARD_W} / ${CARD_H}` }}>
        {src ? (
          // eslint-disable-next-line @next/next/no-img-element -- the card is a picture drawn in the browser
          <img src={src} alt={`${card.symbol} ${card.pct >= 0 ? "gain" : "loss"} card`} className="size-full" />
        ) : failed ? (
          <p role="alert" className="grid size-full place-items-center p-4 text-center text-sm text-muted-foreground">The card couldn&apos;t be drawn. Close this and try again.</p>
        ) : (
          <Skeleton className="size-full" role="status" aria-label="Drawing the card" />
        )}
      </div>
      {note && <p role="alert" className="text-sm font-bold text-destructive">{note}</p>}
      <div className="flex flex-wrap items-center justify-end gap-3">
        <button type="button" onClick={onClose} className="inline-flex h-11 items-center px-3 text-sm font-bold underline underline-offset-4 hover:text-primary">Close</button>
        <button type="button" onClick={() => void copy()} disabled={!src} className="inline-flex h-11 items-center gap-2 border border-border px-5 text-sm font-bold transition-colors hover:border-primary/50 disabled:opacity-50">
          {copied ? <Check className="size-4 text-primary" aria-hidden /> : <Copy className="size-4" aria-hidden />} {copied ? "Copied" : "Copy"}
        </button>
        <button type="button" onClick={() => void download()} disabled={!src} className="cut-btn cut-btn-solid inline-flex h-11 items-center gap-2 px-6 text-sm font-bold disabled:opacity-50">
          <Download className="size-4" aria-hidden /> Download PNG
        </button>
      </div>
    </div>
  );
}
