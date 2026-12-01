"use client";

import { Check, Copy, Download, ImagePlus, Settings, Share2, X } from "lucide-react";
import { useEffect, useRef, useState } from "react";
import { CurrencyPicker } from "@/components/CurrencyPicker";
import { Toggle } from "@/components/kit/kit";
import { Modal } from "@/components/kit/Modal";
import { useSettings } from "@/components/SettingsProvider";
import { Popover, PopoverContent, PopoverTrigger } from "@/components/ui/popover";
import type { Unit } from "@/lib/cotrader/rules.ts";
import { showMoney } from "@/lib/displayMoney.ts";
import { Skeleton } from "@/components/ui/skeleton";
import { CARD_H, CARD_W, drawPnlCard, type PnlCardData } from "@/lib/pnlCard.ts";

/** Whether the card leaves "Paper trade" off, kept in this browser. */
const OPTIONS_KEY = "replay:pnl-card";
const MAX_IMAGE_BYTES = 12 * 1024 * 1024;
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
      {card && <CardBody key={`${card.mint}-${card.kind}-${card.closedAt ?? ""}-${card.pct}`} card={card} />}
    </Modal>
  );
}

function CardBody({ card }: { card: PnlCardData }) {
  const canvas = useRef<HTMLCanvasElement | null>(null);
  const [src, setSrc] = useState<string | null>(null);
  const [failed, setFailed] = useState(false);
  const [copied, setCopied] = useState(false);
  const [note, setNote] = useState<string | null>(null);
  const [hidePaper, setHidePaper] = useState(() => {
    try {
      return localStorage.getItem(OPTIONS_KEY) === "hide-paper";
    } catch {
      return false;
    }
  });
  /** The person's own background picture (an object URL, never uploaded anywhere). */
  const [background, setBackground] = useState<{ url: string; name: string } | null>(null);
  const [options, setOptions] = useState(false);
  /** The currency the amounts are written in: the person's main one until they pick another here. */
  const { settings, rates } = useSettings();
  const [currency, setCurrency] = useState(settings.currency);
  const file = useRef<HTMLInputElement>(null);

  useEffect(() => {
    let alive = true;
    const el = document.createElement("canvas");
    canvas.current = el;
    void drawPnlCard(el, card, { hidePaper, background: background?.url ?? null, format: (n, u) => showMoney(n, { unit: u as Unit, currency, rates }) }).then(
      () => alive && (setFailed(false), setSrc(el.toDataURL("image/png"))),
      () => alive && setFailed(true),
    );
    return () => {
      alive = false;
    };
  }, [card, hidePaper, background, currency, rates]);
  // The picture's address is let go when it is replaced and when the dialog closes.
  useEffect(() => {
    const url = background?.url;
    return () => {
      if (url) URL.revokeObjectURL(url);
    };
  }, [background]);

  const chooseHidePaper = (on: boolean) => {
    setHidePaper(on);
    try {
      if (on) localStorage.setItem(OPTIONS_KEY, "hide-paper");
      else localStorage.removeItem(OPTIONS_KEY);
    } catch {
      /* it applies for now */
    }
  };
  const importImage = (f: File | undefined) => {
    if (!f) return;
    if (!f.type.startsWith("image/")) return setNote("Choose a picture file (PNG, JPG or WebP).");
    if (f.size > MAX_IMAGE_BYTES) return setNote("That picture is too big. Choose one under 12 MB.");
    setNote(null);
    setBackground({ url: URL.createObjectURL(f), name: f.name });
  };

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
      <div className="flex flex-wrap items-center gap-3">
        <button type="button" onClick={() => void download()} disabled={!src} className="inline-flex h-11 items-center gap-2 border border-primary bg-primary px-6 text-sm font-bold text-primary-foreground transition-opacity hover:opacity-90 disabled:opacity-50">
          <Download className="size-4" aria-hidden /> Download PNG
        </button>
        <button type="button" onClick={() => void copy()} disabled={!src} className="inline-flex h-11 items-center gap-2 border border-border px-5 text-sm font-bold transition-colors hover:border-primary/50 disabled:opacity-50">
          {copied ? <Check className="size-4 text-primary" aria-hidden /> : <Copy className="size-4" aria-hidden />} {copied ? "Copied" : "Copy"}
        </button>
        {/* How the card looks: whether it says it is a paper trade, and a picture of their own behind it. */}
        <Popover open={options} onOpenChange={setOptions}>
          <PopoverTrigger asChild>
            <button type="button" aria-label="Card settings" title="Card settings" className="ml-auto grid size-11 place-items-center border border-border text-muted-foreground transition-colors hover:border-primary/50 hover:text-foreground aria-expanded:border-primary/50">
              <Settings className="size-4" aria-hidden />
            </button>
          </PopoverTrigger>
          <PopoverContent align="end" onOpenAutoFocus={(e) => e.preventDefault()} className="w-72 gap-0 rounded-none border border-border bg-card p-0 shadow-none ring-0">
            {card.paper && (
              <div className="flex items-center justify-between gap-3 border-b border-border px-4 py-3">
                <span className="text-sm font-bold">Hide “Paper trade”</span>
                <Toggle on={hidePaper} onChange={chooseHidePaper} label="Hide Paper trade on the card" />
              </div>
            )}
            {card.put !== null && (
              <div className="flex flex-col gap-2 border-b border-border px-4 py-3">
                <span className="text-sm font-bold">Currency</span>
                <CurrencyPicker value={currency} onChange={setCurrency} ariaLabel="Currency on the card" />
              </div>
            )}
            <div className="flex flex-col gap-2 px-4 py-3">
              <span className="text-sm font-bold">Background picture</span>
              <input ref={file} type="file" accept="image/*" className="hidden" onChange={(e) => { importImage(e.target.files?.[0]); e.target.value = ""; }} />
              {background ? (
                <div className="flex items-center justify-between gap-3 text-sm">
                  <span className="min-w-0 truncate text-muted-foreground">{background.name}</span>
                  <button type="button" onClick={() => setBackground(null)} className="inline-flex shrink-0 items-center gap-1.5 text-xs font-bold text-muted-foreground underline underline-offset-4 hover:text-foreground">
                    <X className="size-3.5" aria-hidden /> Remove
                  </button>
                </div>
              ) : (
                <button type="button" onClick={() => file.current?.click()} className="inline-flex h-9 w-fit items-center gap-2 border border-border px-3 text-sm font-bold transition-colors hover:border-primary/50">
                  <ImagePlus className="size-4" aria-hidden /> Import a picture
                </button>
              )}
              <p className="text-xs text-muted-foreground">It stays on your device.</p>
            </div>
          </PopoverContent>
        </Popover>
      </div>
    </div>
  );
}
