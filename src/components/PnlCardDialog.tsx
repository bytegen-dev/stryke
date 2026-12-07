"use client";

import { Check, CircleHelp, Copy, Download, ImagePlus, Pause, Play, RotateCcw, Settings, Share2, Upload, X } from "lucide-react";
import { useTranslations } from "next-intl";
import { useEffect, useRef, useState } from "react";
import { CurrencyPicker } from "@/components/CurrencyPicker";
import { Hint } from "@/components/Hint";
import { Toggle } from "@/components/kit/kit";
import { Modal } from "@/components/kit/Modal";
import { MarkLoader } from "@/components/MarkLoader";
import { useSettings } from "@/components/SettingsProvider";
import { UserAvatar } from "@/components/UserAvatar";
import { useMe } from "@/components/useMe";
import { Popover, PopoverContent, PopoverTrigger } from "@/components/ui/popover";
import { Skeleton } from "@/components/ui/skeleton";
import type { Unit } from "@/lib/cotrader/rules.ts";
import { showMoney } from "@/lib/displayMoney.ts";
import { loadBackground, MAX_BACKGROUND_SECONDS, shrinkPicture, type LoadedBackground } from "@/lib/pnlBackground.ts";
import { BACKGROUND_TYPES, MAX_BACKGROUND_BYTES, MAX_BACKGROUNDS, type BackgroundMeta } from "@/lib/pnl/limits.ts";
import { CARD_H, CARD_W, CARD_WORDS, DOODLE_LOOP_S, doodleOf, pctText, prepareCard, setCardWords, type PnlCardData } from "@/lib/pnlCard.ts";
import { chainOf, type ChainId } from "@/lib/chain/chains.ts";
import { ACCENTS } from "@/lib/settings.ts";
import { shortMint } from "@/lib/format.ts";
import { cn } from "@/lib/utils";

/** A stored colour, if it is one. */
const hex = (v: unknown): string | null => (typeof v === "string" && /^#[0-9a-f]{6}$/i.test(v) ? v.toLowerCase() : null);
/** The card's red for a loss, the same as the dark themes'. */
const GAIN = "#12e26d";
const LOSS = "#fa0025";

/** A colour as one joined box: its swatch (which opens the colour picker) and its code, then a reset back to the default when it has been changed. */
function ColorField({ label, value, changed, onChange, onReset, disabled = false }: { label: string; value: string; changed: boolean; onChange: (hex: string) => void; onReset: () => void; disabled?: boolean }) {
  const t = useTranslations("pnlCard");
  return (
    <div className={cn("flex h-9 border border-border", disabled && "pointer-events-none opacity-40")} aria-disabled={disabled || undefined}>
      <label className="relative flex min-w-0 flex-1 cursor-pointer items-center gap-2 px-2 transition-colors focus-within:bg-secondary hover:bg-secondary">
        <span className="size-5 shrink-0 ring-1 ring-inset ring-foreground/25" style={{ backgroundColor: value }} />
        <span className="font-mono text-xs uppercase">{value.slice(1)}</span>
        <input type="color" aria-label={label} disabled={disabled} value={value} onChange={(e) => onChange(e.target.value.toLowerCase())} className="absolute inset-0 size-full cursor-pointer opacity-0" />
      </label>
      <button type="button" onClick={onReset} disabled={!changed} aria-label={t("resetField", { name: label })} title={changed ? t("backToDefault") : t("theDefault")} className="grid w-9 shrink-0 place-items-center border-l border-border text-muted-foreground transition-colors hover:text-foreground disabled:pointer-events-none disabled:opacity-30">
        <RotateCcw className="size-3.5" aria-hidden />
      </button>
    </div>
  );
}

/** The person's picture as an address the card can draw: an uploaded image as it is, or the generated one (drawn off screen in `holder`) written out as an SVG. */
function facePicture(avatar: string, holder: HTMLElement | null): string | null {
  if (avatar.startsWith("data:image/")) return avatar;
  const svg = holder?.querySelector("svg");
  if (!svg) return null;
  const copy = svg.cloneNode(true) as SVGElement;
  copy.setAttribute("xmlns", "http://www.w3.org/2000/svg");
  return `data:image/svg+xml;charset=utf-8,${encodeURIComponent(new XMLSerializer().serializeToString(copy))}`;
}

/** A heading over a group of the card's settings. */
const Group = ({ title }: { title: string }) => <h3 className="px-4 pt-4 pb-1 text-xs font-bold text-muted-foreground">{title}</h3>;

/** Whether the card leaves "Paper trade" off, kept in this browser. */
const OPTIONS_KEY = "replay:pnl-card";
/** The largest file that can be tried as a background (it only has to open in the browser: keeping one is limited to 1.5 MB). */
const MAX_FILE_BYTES = 60 * 1024 * 1024;

interface Options {
  hidePaper: boolean;
  hideValues: boolean;
  big: "percent" | "amount";
  /** The big figure on a filled block of its colour, instead of glowing. */
  solid: boolean;
  /** The card's own colours for a gain and a loss (`#rrggbb`), or null to follow the app's accent and its red. */
  gainColor: string | null;
  lossColor: string | null;
  /** The card's accent (border, doodles, lines) follows the result when on; otherwise it is `accentColor`. */
  accentAuto: boolean;
  accentColor: string | null;
  /** Leave the token's picture off the card. */
  hideLogo: boolean;
  /** Leave the person's name and picture off the card. */
  hideUser: boolean;
  /** Leave off the card's inner border. */
  hideFrame: boolean;
  /** Leave off the chain's doodles on the right. */
  hideDoodles: boolean;
}
/** The look the person chose last time, kept in this browser. */
function readOptions(): Options {
  const none: Options = { hidePaper: false, hideValues: false, big: "percent", solid: false, gainColor: null, lossColor: null, accentAuto: true, accentColor: null, hideLogo: false, hideUser: false, hideFrame: false, hideDoodles: false };
  try {
    const raw = localStorage.getItem(OPTIONS_KEY);
    if (raw === "hide-paper") return { ...none, hidePaper: true }; // how it was kept before
    const v = JSON.parse(raw ?? "null") as Partial<Options> | null;
    return { hidePaper: v?.hidePaper === true, hideValues: v?.hideValues === true, big: v?.big === "amount" ? "amount" : "percent", solid: v?.solid === true, gainColor: hex(v?.gainColor), lossColor: hex(v?.lossColor), accentAuto: v?.accentAuto !== false, accentColor: hex(v?.accentColor), hideLogo: v?.hideLogo === true, hideUser: v?.hideUser === true, hideFrame: v?.hideFrame === true, hideDoodles: v?.hideDoodles === true };
  } catch {
    return none;
  }
}
/** The longest a saved video is, in milliseconds (a longer background is cut to this). */
const MAX_RECORD_MS = 15_000;

/** The icon button that opens a P&L card. Off, with a title that says why, when there is no gain to show (a token received free, or with no price). */
export function ShareButton({ onClick, disabled, label: given, className }: { onClick: () => void; disabled?: boolean; label?: string; className?: string }) {
  const t = useTranslations("pnlCard");
  const label = given ?? t("share");
  return (
    <button
      type="button"
      onClick={onClick}
      disabled={disabled}
      aria-label={label}
      title={disabled ? t("noGain") : label}
      className={cn("grid size-9 shrink-0 place-items-center border border-border text-muted-foreground transition-colors hover:border-primary/50 hover:text-foreground disabled:pointer-events-none disabled:opacity-40", className)}
    >
      <Upload className="size-4" aria-hidden />
    </button>
  );
}

/**
 * A card with one trade's profit or loss, drawn on a canvas the person can save or copy to share. The canvas on screen is the one that is saved. With a picture behind it, Download
 * saves a picture (PNG); with a video or a GIF behind it the card is drawn again for each frame, and Download records it as a short video. Copy always copies the picture as it is now.
 */
export function PnlCardDialog({ card, onClose }: { card: PnlCardData | null; onClose: () => void }) {
  const t = useTranslations("pnlCard");
  return (
    <Modal open={card !== null} onClose={onClose} title={t("shareTitle")} className="sm:max-w-2xl">
      {card && <CardBody key={`${card.mint}-${card.kind}-${card.closedAt ?? ""}-${card.pct}`} card={card} />}
    </Modal>
  );
}

/** Why a copy did not work, in words for the person. */
function copyProblem(e: unknown): "copyBlocked" | "copyForeign" | "copyNeedsHttps" | "copyUnsupported" | "copyFailed" {
  const name = e instanceof DOMException ? e.name : "";
  if (name === "NotAllowedError") return "copyBlocked";
  if (name === "SecurityError") return "copyForeign";
  if (typeof navigator !== "undefined" && !navigator.clipboard) return "copyNeedsHttps";
  if (typeof ClipboardItem === "undefined") return "copyUnsupported";
  return "copyFailed";
}

function CardBody({ card }: { card: PnlCardData }) {
  const canvas = useRef<HTMLCanvasElement | null>(null);
  const [ready, setReady] = useState(false);
  const [failed, setFailed] = useState(false);
  const [copied, setCopied] = useState(false);
  const t = useTranslations("pnlCard");
  const cm = useTranslations("common");
  const [note, setNote] = useState<string | null>(null);
  /** A line of information (not a problem) under the card. */
  const [hint, setHint] = useState<string | null>(null);
  const [recording, setRecording] = useState(false);
  /** The doodles moving: off until the person presses play, and then Download saves a video. */
  const [playing, setPlaying] = useState(false);
  const [look, setLook] = useState<Options>(readOptions);
  const { hidePaper, hideValues, big, solid, gainColor, lossColor, accentAuto, accentColor, hideLogo, hideUser, hideFrame, hideDoodles } = look;
  const me = useMe();
  const account = me?.account ?? null;
  /** The person's picture, drawn off screen so the card can copy it. */
  const face = useRef<HTMLSpanElement>(null);
  /** The backgrounds the person has saved (null until they are read), and the one on the card. */
  const [saved, setSaved] = useState<BackgroundMeta[] | null>(null);
  const [background, setBackground] = useState<{ id: string | null; file: string; media: LoadedBackground } | null>(null);
  /** Set once the person has chosen or imported one, so the one read from the list does not take its place. */
  const chose = useRef(false);
  const [options, setOptions] = useState(false);
  /** The currency the amounts are written in: the person's main one until they pick another here. */
  const { settings, rates } = useSettings();
  const [currency, setCurrency] = useState(settings.currency);
  /** Gains on the card are drawn in the app's accent, as it looks on the dark themes (the card is always dark), unless the card has its own. */
  const appAccent = settings.accent === "custom" ? settings.customAccent : (ACCENTS.find((a) => a.id === settings.accent)?.swatch ?? ACCENTS[0].swatch);
  const gain = gainColor ?? GAIN;
  const loss = lossColor ?? LOSS;
  /** The result's colour, which the accent takes while it is on Auto. */
  const resultColor = card && card.pct < 0 ? loss : gain;
  // Off Auto, the accent is the colour picked here, or the app's accent until one is (and after a reset).
  const deco = accentAuto ? resultColor : (accentColor ?? appAccent);
  const file = useRef<HTMLInputElement>(null);
  const media = background?.media ?? null;

  // Draw the card, and again for each frame while the background moves.
  useEffect(() => {
    const el = canvas.current;
    if (!el) return;
    let alive = true;
    let raf = 0;
    const who = account && !hideUser ? { name: account.displayName || shortMint(account.wallet), picture: facePicture(account.avatar, face.current) } : null;
    setCardWords(Object.fromEntries(CARD_WORDS.map((w) => [w, t(`word.${w}`)])));
    void prepareCard(el, card, { hidePaper, hideValues, big, solid, gain, loss, accent: accentAuto ? undefined : deco, hideLogo, hideFrame, hideDoodles, shine: playing && !media?.animated, who, format: (n, u) => showMoney(n, { unit: u as Unit, currency, rates }) }).then(
      (painter) => {
        if (!alive) return;
        const start = performance.now();
        const draw = () => {
          painter.paint(media?.frame() ?? null, playing ? (performance.now() - start) / 1000 : 0);
          if ((media?.animated || playing) && alive) raf = requestAnimationFrame(draw);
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
  }, [card, hidePaper, hideValues, big, solid, gain, loss, accentAuto, deco, hideLogo, hideUser, hideFrame, hideDoodles, account, media, playing, currency, rates]);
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
    if (!res.ok) throw new Error("background");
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
    } catch {
      setNote(t("bgFailed"));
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
    if (!f.type.startsWith("image/") && !f.type.startsWith("video/")) return setNote(t("chooseMedia"));
    if (f.size > MAX_FILE_BYTES) return setNote(t("tooBig"));
    chose.current = true;
    setNote(null);
    let loaded: LoadedBackground;
    try {
      loaded = await loadBackground(f);
    } catch (e) {
      return setNote(e instanceof Error ? e.message : t("fileFailed"));
    }
    // A still picture is cut down to the card's size before it is kept (a phone photo is several megabytes, the card is 1200 by 700); a GIF or a video is kept as it is.
    const keep = (await shrinkPicture(f)) ?? f;
    if (keep.size > MAX_BACKGROUND_BYTES || !BACKGROUND_TYPES.includes(keep.type)) {
      setBackground({ id: null, file: f.name, media: loaded });
      return setNote(keep.size > MAX_BACKGROUND_BYTES ? t("over4mb") : t("typeNotSaved"));
    }
    try {
      const res = await fetch("/api/pnl/backgrounds", { method: "POST", headers: { "content-type": keep.type, "x-file-name": encodeURIComponent(f.name) }, body: keep });
      const j = (await res.json().catch(() => null)) as { background?: BackgroundMeta; error?: string } | null;
      if (!res.ok || !j?.background) {
        setBackground({ id: null, file: f.name, media: loaded });
        return setNote(j?.error ?? t("notSaved"));
      }
      setBackground({ id: j.background.id, file: f.name, media: loaded });
      setSaved((list) => [j.background!, ...(list ?? []).filter((m) => m.id !== j.background!.id)].slice(0, MAX_BACKGROUNDS));
    } catch {
      setBackground({ id: null, file: f.name, media: loaded });
      setNote(t("notSaved"));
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

  /** Whether the card moves: a video or GIF behind it, or the doodles playing. */
  const moving = Boolean(media?.animated || playing);

  /** A still card is saved as a PNG; a moving one is recorded for one run, as a video. */
  const download = async () => {
    setNote(null);
    const el = canvas.current;
    if (!el) return;
    if (!moving) {
      const b = await stillBlob();
      return b ? save(b, "png") : setNote(t("pictureFailed"));
    }
    if (typeof MediaRecorder === "undefined" || !el.captureStream) return setNote(t("videoUnsupported"));
    const mime = ["video/mp4;codecs=avc1.42E01E,mp4a.40.2", "video/webm;codecs=vp9,opus", "video/webm;codecs=vp8,opus", "video/mp4", "video/webm"].find((m) => MediaRecorder.isTypeSupported(m));
    setRecording(true);
    try {
      if (media?.animated) await media.restart();
      const stream = el.captureStream(30);
      // A video with sound keeps it in the recording.
      const sound = media?.animated ? media.audio?.() : null;
      if (sound) stream.addTrack(sound);
      const recorder = new MediaRecorder(stream, { ...(mime ? { mimeType: mime } : {}), videoBitsPerSecond: 6_000_000 });
      const chunks: Blob[] = [];
      recorder.ondataavailable = (e) => e.data.size > 0 && chunks.push(e.data);
      const stopped = new Promise<void>((resolve) => (recorder.onstop = () => resolve()));
      recorder.start(250);
      // One run of the background, or else one run of the doodles (which then loops cleanly).
      await new Promise((r) => setTimeout(r, Math.min(media?.animated ? media.durationMs : DOODLE_LOOP_S * 1000, MAX_RECORD_MS)));
      recorder.stop();
      await stopped;
      const type = recorder.mimeType || mime || "video/webm";
      save(new Blob(chunks, { type }), type.includes("mp4") ? "mp4" : "webm");
    } catch {
      setNote(t("videoFailed"));
    } finally {
      media?.releaseAudio?.();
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
      setNote(t(copyProblem(e)));
    }
  };

  /**
   * Shares the card as a picture: through the device's own share sheet where it can send a file (phones, and some computers). Where it cannot, the picture is copied and X's
   * post window is opened, to paste it in. A moving card is shared as the frame it shows now.
   */
  const share = async () => {
    setNote(null);
    setHint(null);
    let popup: Window | null = null;
    try {
      const blob = await stillBlob();
      if (!blob) throw new DOMException("tainted", "SecurityError");
      const text = t("shareText", { symbol: card.symbol, pct: pctText(card.pct) });
      const file = new File([blob], `stryke-pnl-${card.symbol.toLowerCase().replace(/[^a-z0-9]+/g, "-") || "token"}.png`, { type: "image/png" });
      if (navigator.canShare?.({ files: [file] })) {
        await navigator.share({ files: [file], text });
        return;
      }
      popup = window.open("about:blank", "_blank");
      if (typeof ClipboardItem === "undefined" || !navigator.clipboard?.write) throw new Error("unsupported");
      await navigator.clipboard.write([new ClipboardItem({ "image/png": blob })]);
      if (popup) popup.location.href = `https://x.com/intent/post?text=${encodeURIComponent(text)}`;
      setHint(t("sharePaste"));
    } catch (e) {
      popup?.close();
      if (e instanceof DOMException && e.name === "AbortError") return; // the person closed the share sheet
      setNote(t("shareFailed"));
    }
  };

  return (
    <div className="flex flex-col gap-4">
      <div className="relative w-full border border-border" style={{ aspectRatio: `${CARD_W} / ${CARD_H}` }}>
        {account && <span ref={face} aria-hidden className="hidden"><UserAvatar wallet={account.wallet} avatar={account.avatar} size={64} /></span>}
        <canvas ref={canvas} role="img" aria-label={t(card.pct >= 0 ? "gainCard" : "lossCard", { symbol: card.symbol })} className="size-full" />
        {!ready && !failed && <Skeleton className="absolute inset-0 size-full" role="status" aria-label={t("drawing")} />}
        {failed && <p role="alert" className="absolute inset-0 grid place-items-center bg-card p-4 text-center text-sm text-muted-foreground">{t("drawFailed")}</p>}
      </div>
      {note && <p role="alert" className="text-sm font-bold text-destructive">{note}</p>}
      {hint && <p role="status" className="text-sm text-muted-foreground">{hint}</p>}
      <div className="flex items-center gap-1.5 sm:gap-3">
        <button type="button" onClick={() => void download()} aria-label={recording ? t("savingVideo") : moving ? t("downloadVideo") : t("download")} disabled={!ready || recording} className="inline-flex size-10 shrink-0 items-center justify-center gap-2 border border-primary bg-primary sm:h-11 sm:w-auto sm:px-6 text-sm font-bold whitespace-nowrap text-primary-foreground transition-opacity hover:opacity-90 disabled:opacity-50">
          {recording ? <MarkLoader className="size-4" /> : <Download className="size-4" aria-hidden />} <span className="hidden sm:inline">{recording ? t("savingVideo") : moving ? t("downloadVideo") : t("download")}</span>
        </button>
        {/* On a phone the copy button is its icon alone, so the row stays on one line. */}
        <button type="button" onClick={() => void copy()} disabled={!ready || recording} aria-label={copied ? cm("copied") : moving ? t("copyFrame") : cm("copy")} className="inline-flex size-10 shrink-0 items-center justify-center gap-2 border border-border sm:h-11 sm:w-auto sm:px-3.5 text-sm font-bold whitespace-nowrap transition-colors hover:border-primary/50 disabled:opacity-50 sm:px-5">
          {copied ? <Check className="size-4 text-primary" aria-hidden /> : <Copy className="size-4" aria-hidden />} <span className="hidden sm:inline">{copied ? cm("copied") : moving ? t("copyFrame") : cm("copy")}</span>
        </button>
        {moving && (
          <Hint text={t("copyFrameHint")} className="inline-flex items-center no-underline">
            <CircleHelp className="size-4 text-muted-foreground" aria-label={t("whatCopyFrame")} />
          </Hint>
        )}
        {/* How the card looks: its currency, whether it says it is a paper trade, and a picture, GIF or video of their own behind it. */}
        {/* Sets the doodles moving; while they move, Download saves a video of one run. */}
        <button type="button" onClick={() => setPlaying((p) => !p)} aria-pressed={playing} aria-label={playing ? t("stopMovement") : t("playDoodles")} title={playing ? t("stop") : t("playTitle")} disabled={recording} className="ml-auto grid size-10 shrink-0 sm:size-11 place-items-center border border-border text-muted-foreground transition-colors hover:border-primary/50 hover:text-foreground aria-pressed:border-primary aria-pressed:text-primary disabled:opacity-50">
          {playing ? <Pause className="size-4" aria-hidden /> : <Play className="size-4" aria-hidden />}
        </button>
        <Popover open={options} onOpenChange={setOptions}>
          <PopoverTrigger asChild>
            <button type="button" aria-label={t("settings")} title={t("settings")} className="grid size-10 shrink-0 sm:size-11 place-items-center border border-border text-muted-foreground transition-colors hover:border-primary/50 hover:text-foreground aria-expanded:border-primary/50">
              <Settings className="size-4" aria-hidden />
            </button>
          </PopoverTrigger>
          <PopoverContent align="end" onOpenAutoFocus={(e) => e.preventDefault()} className="max-h-[min(36rem,var(--radix-popover-content-available-height))] w-80 gap-0 overflow-y-auto rounded-none border border-border bg-card p-0 shadow-none ring-0 [scrollbar-width:none] [&::-webkit-scrollbar]:hidden">
            {/* Colours: the app's accent and red until changed here. The card is always dark, so the dark themes' colours are the defaults. */}
            <Group title={t("colors")} />
            <div className="flex items-center justify-between gap-3 px-4 py-2">
              <span className="text-sm">{t("gain")}</span>
              <div className="w-36"><ColorField label={t("gainColor")} value={gain} changed={gainColor !== null} onChange={(c) => choose({ gainColor: c === GAIN ? null : c })} onReset={() => choose({ gainColor: null })} /></div>
            </div>
            <div className="flex items-center justify-between gap-3 px-4 py-2">
              <span className="text-sm">{t("loss")}</span>
              <div className="w-36"><ColorField label={t("lossColor")} value={loss} changed={lossColor !== null} onChange={(c) => choose({ lossColor: c === LOSS ? null : c })} onReset={() => choose({ lossColor: null })} /></div>
            </div>
            {/* The accent dresses the card: its inner border, the doodles and the diagonal lines. On Auto it takes the result's colour. */}
            <div className="flex items-center justify-between gap-3 px-4 py-2">
              <span className="text-sm">{t("accent")}</span>
              <span className="flex items-center gap-2 text-xs text-muted-foreground">
                {t("auto")}
                <Toggle on={accentAuto} onChange={(on) => choose({ accentAuto: on })} label={t("autoLabel")} />
              </span>
            </div>
            <div className="flex items-center justify-end gap-3 px-4 pb-3">
              <div className="w-36"><ColorField label={t("accentColor")} value={deco} disabled={accentAuto} changed={!accentAuto && accentColor !== null} onChange={(c) => choose({ accentColor: c === appAccent ? null : c })} onReset={() => choose({ accentColor: null })} /></div>
            </div>

            <div className="border-t border-border" />
            <Group title={t("bigNumber")} />
            {card.put !== null && (
              <div className="px-4 py-2">
                <div role="radiogroup" aria-label={t("bigNumber")} className={cn("grid grid-cols-2 border border-border", hideValues && "opacity-50")}>
                  {(["percent", "amount"] as const).map((v) => (
                    <button key={v} type="button" role="radio" aria-checked={big === v} disabled={hideValues} onClick={() => choose({ big: v })} className={cn("h-9 text-sm font-bold transition-colors", big === v ? "bg-primary text-primary-foreground" : "text-muted-foreground hover:text-foreground")}>
                      {v === "percent" ? t("percent") : cm("amount")}
                    </button>
                  ))}
                </div>
              </div>
            )}
            <div className="flex items-center justify-between gap-3 px-4 py-2 pb-3">
              <span className="text-sm">{t("solid")}</span>
              <Toggle on={solid} onChange={(on) => choose({ solid: on })} label={t("solidLabel")} />
            </div>

            <div className="border-t border-border" />
            <Group title={t("showOn")} />
            {card.put !== null && (
              <div className="flex items-center justify-between gap-3 px-4 py-2">
                <span className="text-sm">{t("amounts")}</span>
                <Toggle on={!hideValues} onChange={(on) => choose({ hideValues: !on })} label={t("amountsLabel")} />
              </div>
            )}
            <div className="flex items-center justify-between gap-3 px-4 py-2">
              <span className="text-sm">{t("tokenPicture")}</span>
              <Toggle on={!hideLogo} onChange={(on) => choose({ hideLogo: !on })} label={t("tokenPictureLabel")} />
            </div>
            {doodleOf(card) && (
              <div className="flex items-center justify-between gap-3 px-4 py-2">
                <span className="text-sm">{t("doodles", { name: doodleOf(card) === "hyperliquid" ? "Hyperliquid" : chainOf(doodleOf(card) as ChainId).label })}</span>
                <Toggle on={!hideDoodles} onChange={(on) => choose({ hideDoodles: !on })} label={t("doodlesLabel")} />
              </div>
            )}
            <div className="flex items-center justify-between gap-3 px-4 py-2">
              <span className="text-sm">{t("frame")}</span>
              <Toggle on={!hideFrame} onChange={(on) => choose({ hideFrame: !on })} label={t("frameLabel")} />
            </div>
            {account && (
              <div className="flex items-center justify-between gap-3 px-4 py-2">
                <span className="text-sm">{t("you")}</span>
                <Toggle on={!hideUser} onChange={(on) => choose({ hideUser: !on })} label={t("youLabel")} />
              </div>
            )}
            {card.paper && (
              <div className="flex items-center justify-between gap-3 px-4 py-2">
                <span className="text-sm">{t("demoTrade")}</span>
                <Toggle on={!hidePaper} onChange={(on) => choose({ hidePaper: !on })} label={t("demoTradeLabel")} />
              </div>
            )}
            {card.put !== null && !hideValues && (
              <div className="flex flex-col gap-2 px-4 pt-2 pb-3">
                <span className="text-sm">{t("currency")}</span>
                <CurrencyPicker value={currency} onChange={setCurrency} ariaLabel={t("currencyLabel")} />
              </div>
            )}
            <div className="mt-1 border-t border-border" />
            <Group title={t("background")} />
            <div className="flex flex-col gap-2 px-4 pt-1 pb-4">
              <input ref={file} type="file" accept="image/*,video/*" className="hidden" onChange={(e) => { void importFile(e.target.files?.[0]); e.target.value = ""; }} />
              {(saved?.length ?? 0) > 0 && (
                <ul role="radiogroup" aria-label={t("savedBackgrounds")} className="flex flex-col">
                  <li>
                    <button type="button" role="radio" aria-checked={background === null} onClick={() => { chose.current = true; setBackground(null); }} className="flex h-8 w-full items-center gap-2 text-left text-sm text-muted-foreground transition-colors hover:text-foreground">
                      <span className={cn("grid size-4 shrink-0 place-items-center border", background === null ? "border-primary" : "border-border")}>{background === null && <Check className="size-3 text-primary" aria-hidden />}</span> {t("none")}
                    </button>
                  </li>
                  {saved!.map((m) => (
                    <li key={m.id} className="flex items-center gap-1">
                      <button type="button" role="radio" aria-checked={background?.id === m.id} onClick={() => void chooseSaved(m)} className="flex h-8 min-w-0 flex-1 items-center gap-2 text-left text-sm transition-colors hover:text-primary">
                        <span className={cn("grid size-4 shrink-0 place-items-center border", background?.id === m.id ? "border-primary" : "border-border")}>{background?.id === m.id && <Check className="size-3 text-primary" aria-hidden />}</span>
                        <span className="truncate">{m.name}</span>
                      </button>
                      <button type="button" onClick={() => void removeSaved(m)} aria-label={t("deleteNamed", { name: m.name })} title={cm("delete")} className="grid size-7 shrink-0 place-items-center text-muted-foreground transition-colors hover:text-destructive">
                        <X className="size-3.5" aria-hidden />
                      </button>
                    </li>
                  ))}
                </ul>
              )}
              {background && background.id === null && <p className="truncate text-xs text-muted-foreground">{t("using", { file: background.file })}</p>}
              <button type="button" onClick={() => file.current?.click()} className="inline-flex h-9 w-fit items-center gap-2 border border-border px-3 text-sm font-bold transition-colors hover:border-primary/50">
                <ImagePlus className="size-4" aria-hidden /> {t("importMedia")}
              </button>
              <p className="text-xs text-muted-foreground">{t("limits", { seconds: MAX_BACKGROUND_SECONDS })}</p>
            </div>
          </PopoverContent>
        </Popover>
        {/* At the right end of the row: an icon alone, named for screen readers and in its tooltip. */}
        <button type="button" onClick={() => void share()} disabled={!ready || recording} aria-label={t("shareButton")} title={t("shareButton")} className="inline-flex size-10 shrink-0 items-center justify-center sm:size-11 border border-border transition-colors hover:border-primary/50 disabled:opacity-50">
          <Share2 className="size-4" aria-hidden />
        </button>
      </div>
    </div>
  );
}
