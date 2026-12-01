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
import { BACKGROUND_TYPES, MAX_BACKGROUND_BYTES, type BackgroundMeta } from "@/lib/pnl/limits.ts";
import { CARD_H, CARD_W, prepareCard, type PnlCardData } from "@/lib/pnlCard.ts";
import { cn } from "@/lib/utils";

/** Whether the card leaves "Paper trade" off, kept in this browser. */
const OPTIONS_KEY = "replay:pnl-card";
/** The largest file that can be tried as a background (it only has to open in the browser: keeping one is limited to 4 MB). */
const MAX_FILE_BYTES = 60 * 1024 * 1024;

interface Options {
  hidePaper: boolean;
  hideValues: boolean;
  big: "percent" | "amount";
}
/** The look the person chose last time, kept in this browser. */
function readOptions(): Options {
  const none: Options = { hidePaper: false, hideValues: false, big: "percent" };
  try {
    const raw = localStorage.getItem(OPTIONS_KEY);
    if (raw === "hide-paper") return { ...none, hidePaper: true }; // how it was kept before
    const v = JSON.parse(raw ?? "null") as Partial<Options> | null;
    return { hidePaper: v?.hidePaper === true, hideValues: v?.hideValues === true, big: v?.big === "amount" ? "amount" : "percent" };
  } catch {
    return none;
  }
}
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
  const [look, setLook] = useState<Options>(readOptions);
  const { hidePaper, hideValues, big } = look;
  /** The backgrounds the person has saved (null until they are read), and the one on the card. */
  const [saved, setSaved] = useState<BackgroundMeta[] | null>(null);
  const [background, setBackground] = useState<{ id: string | null; file: string; media: LoadedBackground } | null>(null);
  /** Set once the person has chosen or imported one, so the one read from the list does not take its place. */
  const chose = useRef(false);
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
    void prepareCard(el, card, { hidePaper, hideValues, big, format: (n, u) => showMoney(n, { unit: u as Unit, currency, rates }) }).then(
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
  }, [card, hidePaper, hideValues, big, media, currency, rates]);
  // What the background holds is let go when it is replaced and when the dialog closes.
  useEffect(() => {
    return () => media?.dispose();
  }, [media]);

  const choose = (next: Partial<Options>) => {
    const value = { ...look, ...next };
    setLook(value);
    try {
      localStorage.setItem(OPTIONS_KEY, JSON.stringify(value));
    } catch {
      /* it applies for now */
    }
  };

  /** Opens a saved background's file. */
  const openSaved = async (meta: BackgroundMeta) => {
    const res = await fetch(`/api/pnl/backgrounds/${meta.id}`);
    if (!res.ok) throw new Error("That background couldn't be opened.");
    return { media: await loadBackground(new File([await res.blob()], meta.name, { type: meta.mime })) };
  };

  // The saved backgrounds are read when the card opens, and the one used last is put behind it (unless the person has already chosen another).
  useEffect(() => {
    let alive = true;
    void (async () => {
      try {
        const res = await fetch("/api/pnl/backgrounds", { cache: "no-store" });
        const j = (await res.json().catch(() => null)) as { backgrounds?: BackgroundMeta[] } | null;
        const list = res.ok ? (j?.backgrounds ?? []) : [];
        if (!alive) return;
        setSaved(list);
        if (list[0] && !chose.current) {
          const loaded = await openSaved(list[0]);
          if (!alive || chose.current) return loaded.media.dispose();
          setBackground({ id: list[0].id, file: list[0].name, media: loaded.media });
        }
      } catch {
        if (alive) setSaved([]);
      }
    })();
    return () => {
      alive = false;
    };
  }, []);

  /** Puts a saved background behind the card, and makes it the one that comes up first next time. */
  const chooseSaved = async (meta: BackgroundMeta) => {
    chose.current = true;
    setNote(null);
    try {
      const { media: loaded } = await openSaved(meta);
      setBackground({ id: meta.id, file: meta.name, media: loaded });
      setSaved((list) => (list ? [meta, ...list.filter((m) => m.id !== meta.id)] : list));
      void fetch(`/api/pnl/backgrounds/${meta.id}/use`, { method: "POST" }).catch(() => undefined);
    } catch (e) {
      setNote(e instanceof Error ? e.message : "That background couldn't be opened.");
    }
  };

  /** Forgets a saved background (and takes it off the card if it is the one there). */
  const removeSaved = async (meta: BackgroundMeta) => {
    chose.current = true;
    setSaved((list) => (list ? list.filter((m) => m.id !== meta.id) : list));
    setBackground((b) => (b?.id === meta.id ? null : b));
    await fetch(`/api/pnl/backgrounds/${meta.id}`, { method: "DELETE" }).catch(() => undefined);
  };

  /** A file the person picked: tried behind the card, and kept in their saved backgrounds when it is small enough. */
  const importFile = async (f: File | undefined) => {
    if (!f) return;
    if (!f.type.startsWith("image/") && !f.type.startsWith("video/")) return setNote("Choose a picture, a GIF or a short video.");
    if (f.size > MAX_FILE_BYTES) return setNote("That file is too big to use. Choose a smaller one.");
    chose.current = true;
    setNote(null);
    let loaded: LoadedBackground;
    try {
      loaded = await loadBackground(f);
    } catch (e) {
      return setNote(e instanceof Error ? e.message : "That file couldn't be opened.");
    }
    if (f.size > MAX_BACKGROUND_BYTES || !BACKGROUND_TYPES.includes(f.type)) {
      setBackground({ id: null, file: f.name, media: loaded });
      return setNote(f.size > MAX_BACKGROUND_BYTES ? "It is over 4 MB, so it is used now but not saved." : "That type can be used now but not saved.");
    }
    try {
      const res = await fetch("/api/pnl/backgrounds", { method: "POST", headers: { "content-type": f.type, "x-file-name": encodeURIComponent(f.name) }, body: f });
      const j = (await res.json().catch(() => null)) as { background?: BackgroundMeta; error?: string } | null;
      if (!res.ok || !j?.background) {
        setBackground({ id: null, file: f.name, media: loaded });
        return setNote(j?.error ?? "It is used now but couldn't be saved.");
      }
      setBackground({ id: j.background.id, file: f.name, media: loaded });
      setSaved((list) => [j.background!, ...(list ?? []).filter((m) => m.id !== j.background!.id)].slice(0, 6));
    } catch {
      setBackground({ id: null, file: f.name, media: loaded });
      setNote("It is used now but couldn't be saved.");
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
                <Toggle on={hidePaper} onChange={(on) => choose({ hidePaper: on })} label="Hide Paper trade on the card" />
              </div>
            )}
            {card.put !== null && (
              <>
                <div className="flex items-center justify-between gap-3 border-b border-border px-4 py-3">
                  <span className="text-sm font-bold">Hide values</span>
                  <Toggle on={hideValues} onChange={(on) => choose({ hideValues: on })} label="Hide the amounts on the card" />
                </div>
                <div className={cn("flex flex-col gap-2 border-b border-border px-4 py-3", hideValues && "opacity-50")}>
                  <span className="text-sm font-bold">Big number</span>
                  <div role="radiogroup" aria-label="Big number" className="grid grid-cols-2 border border-border">
                    {(["percent", "amount"] as const).map((v) => (
                      <button key={v} type="button" role="radio" aria-checked={big === v} disabled={hideValues} onClick={() => choose({ big: v })} className={cn("h-9 text-sm font-bold transition-colors", big === v ? "bg-primary text-primary-foreground" : "text-muted-foreground hover:text-foreground")}>
                        {v === "percent" ? "Percent" : "Amount"}
                      </button>
                    ))}
                  </div>
                </div>
                <div className="flex flex-col gap-2 border-b border-border px-4 py-3">
                  <span className="text-sm font-bold">Currency</span>
                  <CurrencyPicker value={currency} onChange={setCurrency} ariaLabel="Currency on the card" />
                </div>
              </>
            )}
            <div className="flex flex-col gap-2 px-4 py-3">
              <span className="text-sm font-bold">Background</span>
              <input ref={file} type="file" accept="image/*,video/*" className="hidden" onChange={(e) => { void importFile(e.target.files?.[0]); e.target.value = ""; }} />
              {(saved?.length ?? 0) > 0 && (
                <ul role="radiogroup" aria-label="Saved backgrounds" className="flex flex-col">
                  <li>
                    <button type="button" role="radio" aria-checked={background === null} onClick={() => { chose.current = true; setBackground(null); }} className="flex h-8 w-full items-center gap-2 text-left text-sm text-muted-foreground transition-colors hover:text-foreground">
                      <span className={cn("grid size-4 shrink-0 place-items-center border", background === null ? "border-primary" : "border-border")}>{background === null && <Check className="size-3 text-primary" aria-hidden />}</span> None
                    </button>
                  </li>
                  {saved!.map((m) => (
                    <li key={m.id} className="flex items-center gap-1">
                      <button type="button" role="radio" aria-checked={background?.id === m.id} onClick={() => void chooseSaved(m)} className="flex h-8 min-w-0 flex-1 items-center gap-2 text-left text-sm transition-colors hover:text-primary">
                        <span className={cn("grid size-4 shrink-0 place-items-center border", background?.id === m.id ? "border-primary" : "border-border")}>{background?.id === m.id && <Check className="size-3 text-primary" aria-hidden />}</span>
                        <span className="truncate">{m.name}</span>
                      </button>
                      <button type="button" onClick={() => void removeSaved(m)} aria-label={`Delete ${m.name}`} title="Delete" className="grid size-7 shrink-0 place-items-center text-muted-foreground transition-colors hover:text-destructive">
                        <X className="size-3.5" aria-hidden />
                      </button>
                    </li>
                  ))}
                </ul>
              )}
              {background && background.id === null && <p className="truncate text-xs text-muted-foreground">Using {background.file} (not saved)</p>}
              <button type="button" onClick={() => file.current?.click()} className="inline-flex h-9 w-fit items-center gap-2 border border-border px-3 text-sm font-bold transition-colors hover:border-primary/50">
                <ImagePlus className="size-4" aria-hidden /> Import a picture, GIF or video
              </button>
              <p className="text-xs text-muted-foreground">A video or GIF up to {MAX_BACKGROUND_SECONDS} seconds. Up to 4 MB is saved.</p>
            </div>
          </PopoverContent>
        </Popover>
      </div>
    </div>
  );
}
