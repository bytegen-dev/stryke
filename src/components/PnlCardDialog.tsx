"use client";

import { Check, Copy, Download, ImagePlus, Settings, Share2, X } from "lucide-react";
import { useEffect, useRef, useState } from "react";
import { CurrencyPicker } from "@/components/CurrencyPicker";
import { Toggle } from "@/components/kit/kit";
import { Modal } from "@/components/kit/Modal";
import { MarkLoader } from "@/components/MarkLoader";
import { useSettings } from "@/components/SettingsProvider";
import { Popover, PopoverContent, PopoverTrigger } from "@/components/ui/popover";
import { Skeleton } from "@/components/ui/skeleton";
import type { Unit } from "@/lib/cotrader/rules.ts";
import { showMoney } from "@/lib/displayMoney.ts";
import { loadBackground, MAX_BACKGROUND_SECONDS, type LoadedBackground } from "@/lib/pnlBackground.ts";
import { CARD_H, CARD_W, prepareCard, type PnlCardData } from "@/lib/pnlCard.ts";
import { cn } from "@/lib/utils";

/** Whether the card leaves "Paper trade" off, kept in this browser. */
const OPTIONS_KEY = "replay:pnl-card";
const MAX_FILE_BYTES = 60 * 1024 * 1024;
/** The longest a saved video is, in milliseconds (a longer background is cut to this). */
const MAX_RECORD_MS = 15_000;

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
 * A card with one trade's profit or loss, drawn on a canvas the person can save or copy to share. The canvas on screen is the one that is saved. With a picture behind it, Download
 * saves a picture (PNG); with a video or a GIF behind it the card is drawn again for each frame, and Download records it as a short video. Copy always copies the picture as it is now.
 */
export function PnlCardDialog({ card, onClose }: { card: PnlCardData | null; onClose: () => void }) {
  return (
    <Modal open={card !== null} onClose={onClose} title="Share your P&L" className="sm:max-w-2xl">
      {card && <CardBody key={`${card.mint}-${card.kind}-${card.closedAt ?? ""}-${card.pct}`} card={card} />}
    </Modal>
  );
}

/** Why a copy did not work, in words for the person. */
function copyProblem(e: unknown): string {
  const name = e instanceof DOMException ? e.name : "";
  if (name === "NotAllowedError") return "The browser blocked copying. Click the card, then press Copy again.";
  if (name === "SecurityError") return "The browser won't copy a card with a picture from another site on it. Download it instead.";
  if (typeof navigator !== "undefined" && !navigator.clipboard) return "Copying needs a secure (https) page. Download it instead.";
  if (typeof ClipboardItem === "undefined") return "This browser can't copy a picture. Download it instead.";
  return "The picture couldn't be copied. Download it instead.";
}

function CardBody({ card }: { card: PnlCardData }) {
  const canvas = useRef<HTMLCanvasElement | null>(null);
  const [ready, setReady] = useState(false);
  const [failed, setFailed] = useState(false);
  const [copied, setCopied] = useState(false);
  const [note, setNote] = useState<string | null>(null);
  const [recording, setRecording] = useState(false);
  const [hidePaper, setHidePaper] = useState(() => {
    try {
      return localStorage.getItem(OPTIONS_KEY) === "hide-paper";
    } catch {
      return false;
    }
  });
  /** The person's own background (a picture, a GIF or a video), which stays on their device. */
  const [background, setBackground] = useState<{ file: string; media: LoadedBackground } | null>(null);
  const [options, setOptions] = useState(false);
  /** The currency the amounts are written in: the person's main one until they pick another here. */
  const { settings, rates } = useSettings();
  const [currency, setCurrency] = useState(settings.currency);
  const file = useRef<HTMLInputElement>(null);
  const media = background?.media ?? null;

  // Draw the card, and again for each frame while the background moves.
  useEffect(() => {
    const el = canvas.current;
    if (!el) return;
    let alive = true;
    let raf = 0;
    void prepareCard(el, card, { hidePaper, format: (n, u) => showMoney(n, { unit: u as Unit, currency, rates }) }).then(
      (painter) => {
        if (!alive) return;
        const draw = () => {
          painter.paint(media?.frame() ?? null);
          if (media?.animated && alive) raf = requestAnimationFrame(draw);
        };
        draw();
        setFailed(false);
        setReady(true);
      },
      () => alive && setFailed(true),
    );
    return () => {
      alive = false;
      cancelAnimationFrame(raf);
    };
  }, [card, hidePaper, media, currency, rates]);
  // What the background holds is let go when it is replaced and when the dialog closes.
  useEffect(() => {
    return () => media?.dispose();
  }, [media]);

  const chooseHidePaper = (on: boolean) => {
    setHidePaper(on);
    try {
      if (on) localStorage.setItem(OPTIONS_KEY, "hide-paper");
      else localStorage.removeItem(OPTIONS_KEY);
    } catch {
      /* it applies for now */
    }
  };
  const importFile = async (f: File | undefined) => {
    if (!f) return;
    if (!f.type.startsWith("image/") && !f.type.startsWith("video/")) return setNote("Choose a picture, a GIF or a short video.");
    if (f.size > MAX_FILE_BYTES) return setNote("That file is too big. Choose one under 60 MB.");
    setNote(null);
    try {
      const loaded = await loadBackground(f);
      setBackground({ file: f.name, media: loaded });
    } catch (e) {
      setNote(e instanceof Error ? e.message : "That file couldn't be opened.");
    }
  };

  const stillBlob = () => new Promise<Blob | null>((resolve) => (canvas.current ? canvas.current.toBlob(resolve, "image/png") : resolve(null)));
  const save = (blob: Blob, ext: string) => {
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = `replay-pnl-${card.symbol.toLowerCase().replace(/[^a-z0-9]+/g, "-") || "token"}.${ext}`;
    a.click();
    setTimeout(() => URL.revokeObjectURL(url), 2000);
  };

  /** A still card is saved as a PNG; with a moving background the canvas is recorded for one run of it, as a video. */
  const download = async () => {
    setNote(null);
    const el = canvas.current;
    if (!el) return;
    if (!media?.animated) {
      const b = await stillBlob();
      return b ? save(b, "png") : setNote("The picture couldn't be made. Try again.");
    }
    if (typeof MediaRecorder === "undefined" || !el.captureStream) return setNote("This browser can't save a video. Copy a still picture instead.");
    const mime = ["video/mp4;codecs=avc1.42E01E,mp4a.40.2", "video/webm;codecs=vp9,opus", "video/webm;codecs=vp8,opus", "video/mp4", "video/webm"].find((m) => MediaRecorder.isTypeSupported(m));
    setRecording(true);
    try {
      await media.restart();
      const stream = el.captureStream(30);
      // A video with sound keeps it in the recording.
      const sound = media.audio?.();
      if (sound) stream.addTrack(sound);
      const recorder = new MediaRecorder(stream, { ...(mime ? { mimeType: mime } : {}), videoBitsPerSecond: 6_000_000 });
      const chunks: Blob[] = [];
      recorder.ondataavailable = (e) => e.data.size > 0 && chunks.push(e.data);
      const stopped = new Promise<void>((resolve) => (recorder.onstop = () => resolve()));
      recorder.start(250);
      await new Promise((r) => setTimeout(r, Math.min(media.durationMs, MAX_RECORD_MS)));
      recorder.stop();
      await stopped;
      const type = recorder.mimeType || mime || "video/webm";
      save(new Blob(chunks, { type }), type.includes("mp4") ? "mp4" : "webm");
    } catch {
      setNote("The video couldn't be saved. Try again, or copy a still picture.");
    } finally {
      media.releaseAudio?.();
      setRecording(false);
    }
  };

  /** Copies the card as a picture. The picture is handed to the clipboard as a promise, inside the click, which is what Safari needs, and Chrome and Firefox accept too. */
  const copy = async () => {
    setNote(null);
    try {
      if (typeof ClipboardItem === "undefined" || !navigator.clipboard?.write) throw new Error("unsupported");
      await navigator.clipboard.write([new ClipboardItem({ "image/png": stillBlob().then((b) => b ?? Promise.reject(new DOMException("tainted", "SecurityError"))) })]);
      setCopied(true);
      setTimeout(() => setCopied(false), 1800);
    } catch (e) {
      setNote(copyProblem(e));
    }
  };

  return (
    <div className="flex flex-col gap-4">
      <div className="relative w-full border border-border" style={{ aspectRatio: `${CARD_W} / ${CARD_H}` }}>
        <canvas ref={canvas} role="img" aria-label={`${card.symbol} ${card.pct >= 0 ? "gain" : "loss"} card`} className="size-full" />
        {!ready && !failed && <Skeleton className="absolute inset-0 size-full" role="status" aria-label="Drawing the card" />}
        {failed && <p role="alert" className="absolute inset-0 grid place-items-center bg-card p-4 text-center text-sm text-muted-foreground">The card couldn&apos;t be drawn. Close this and try again.</p>}
      </div>
      {note && <p role="alert" className="text-sm font-bold text-destructive">{note}</p>}
      <div className="flex flex-wrap items-center gap-3">
        <button type="button" onClick={() => void download()} disabled={!ready || recording} className="inline-flex h-11 items-center gap-2 border border-primary bg-primary px-6 text-sm font-bold text-primary-foreground transition-opacity hover:opacity-90 disabled:opacity-50">
          {recording ? <MarkLoader className="size-4" /> : <Download className="size-4" aria-hidden />} {recording ? "Saving the video" : "Download"}
        </button>
        <button type="button" onClick={() => void copy()} disabled={!ready || recording} className="inline-flex h-11 items-center gap-2 border border-border px-5 text-sm font-bold transition-colors hover:border-primary/50 disabled:opacity-50">
          {copied ? <Check className="size-4 text-primary" aria-hidden /> : <Copy className="size-4" aria-hidden />} {copied ? "Copied" : media?.animated ? "Copy still" : "Copy"}
        </button>
        {media?.animated && <span className="text-xs text-muted-foreground">Download saves the video. A browser can only copy a still picture.</span>}
        {/* How the card looks: its currency, whether it says it is a paper trade, and a picture, GIF or video of their own behind it. */}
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
              <span className="text-sm font-bold">Background</span>
              <input ref={file} type="file" accept="image/*,video/*" className="hidden" onChange={(e) => { void importFile(e.target.files?.[0]); e.target.value = ""; }} />
              {background ? (
                <div className="flex items-center justify-between gap-3 text-sm">
                  <span className="min-w-0 truncate text-muted-foreground">{background.file}</span>
                  <button type="button" onClick={() => setBackground(null)} className="inline-flex shrink-0 items-center gap-1.5 text-xs font-bold text-muted-foreground underline underline-offset-4 hover:text-foreground">
                    <X className="size-3.5" aria-hidden /> Remove
                  </button>
                </div>
              ) : (
                <button type="button" onClick={() => file.current?.click()} className="inline-flex h-9 w-fit items-center gap-2 border border-border px-3 text-sm font-bold transition-colors hover:border-primary/50">
                  <ImagePlus className="size-4" aria-hidden /> Import a picture, GIF or video
                </button>
              )}
              <p className="text-xs text-muted-foreground">A video or GIF up to {MAX_BACKGROUND_SECONDS} seconds. It stays on your device.</p>
            </div>
          </PopoverContent>
        </Popover>
      </div>
    </div>
  );
}
