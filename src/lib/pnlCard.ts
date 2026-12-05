import { fmtChange } from "./tokens/format.ts";
import { brandSvg, MARK, WORDMARK } from "./brand.ts";
import { SITE_HOST } from "./links.ts";

/** What a shareable profit-and-loss card says: one token, what was put in, what it is worth (or was sold for), and the gain. */
export interface PnlCardData {
  symbol: string;
  name: string;
  mint: string;
  /** The token's picture address, when it has one (it is drawn only if the browser may read it, else a letter stands in). */
  logo: string | null;
  /** An open position (worth this now), or a sale that happened (sold for this). */
  kind: "position" | "closed";
  /** Paper trades are marked as such on the card. */
  paper: boolean;
  /** The gain in percent. */
  pct: number;
  /** What was put in and what it is worth or was sold for, in `unit`. Null when balances are hidden: then only the percent is shown. */
  put: number | null;
  worth: number | null;
  /** The coin those amounts are in (SOL, ETH, BNB or USD). */
  unit: string;
  /** Seconds since 1970: when the position was opened, and (for a sale) when it was sold. */
  openedAt: number | null;
  closedAt: number | null;
  /** The site address at the foot: stryke.markets, or a page of it (stryke.markets/perps). */
  link?: string;
  /** The picture is a round icon (a perps market's, as the app shows it in a circle): drawn in a dark circle instead of a white square. */
  roundLogo?: boolean;
  /** Whose marks are doodled on the right: Hyperliquid's for perps. When not given, Solana's for a trade in SOL, and none otherwise. */
  doodle?: Doodle;
}

/** A chain or exchange whose mark can be doodled on the card. */
export type Doodle = "solana" | "hyperliquid";

/** The marks, as 24-unit paths (from web3icons, the app's icon set), drawn as outlines. */
const MARKS: Record<Doodle, string> = {
  solana: "M18.413 7.903a.62.62 0 0 1-.411.162H3.58c-.512 0-.77-.585-.416-.928l2.369-2.283a.6.6 0 0 1 .41-.17H20.42c.517 0 .77.591.41.935zm0 11.255a.62.62 0 0 1-.411.157H3.58c-.512 0-.77-.58-.416-.922l2.369-2.29a.6.6 0 0 1 .41-.163H20.42c.517 0 .77.585.41.928zm0-8.686a.62.62 0 0 0-.411-.157H3.58c-.512 0-.77.58-.416.922l2.369 2.29a.6.6 0 0 0 .41.163H20.42c.517 0 .77-.585.41-.928z",
  hyperliquid: "M21 11.937a9.4 9.4 0 0 1-.901 4.112c-.867 1.863-2.947 3.387-4.846 1.765-1.55-1.322-1.837-4.005-4.157-4.398-3.07-.361-3.145 3.092-5.15 3.482-2.236.44-2.978-3.206-2.945-4.862s.487-3.984 2.43-3.984c2.236 0 2.386 3.283 5.224 3.105 2.81-.186 2.86-3.602 4.696-5.064 1.585-1.264 3.448-.337 4.381 1.184.865 1.406 1.245 3.057 1.265 4.66z",
};

/** Where the doodles sit on the right of the card: centre, size in pixels, turn in degrees, and how strong. Fixed, so every card of a kind looks the same. */
const DOODLES: { x: number; y: number; size: number; turn: number; a: number }[] = [
  { x: 930, y: 250, size: 230, turn: -14, a: 0.5 },
  { x: 1080, y: 470, size: 120, turn: 18, a: 0.35 },
  { x: 800, y: 500, size: 84, turn: 32, a: 0.28 },
  { x: 1100, y: 190, size: 70, turn: -30, a: 0.3 },
  { x: 900, y: 590, size: 56, turn: -8, a: 0.22 },
];
/** Small marks between them: sparkles and dots, as a hand would add. */
const SPARKS: { x: number; y: number; r: number }[] = [
  { x: 790, y: 300, r: 10 },
  { x: 1010, y: 380, r: 7 },
  { x: 1130, y: 330, r: 6 },
  { x: 850, y: 170, r: 6 },
  { x: 1000, y: 600, r: 8 },
];

/** A position, as the card for it, or null when it has no cost to measure a gain from (received free) or no price. */
export function positionCard(
  p: { mint: string; cost: number; value: number | null; gainPct: number | null; openedAt: number; unit: string },
  brief: { symbol?: string; name?: string; logo?: string | null } | undefined,
  opts: { paper: boolean; hide: boolean; /** Whose marks are doodled on the card, when the unit does not say (a demo trade is in dollars). */ doodle?: Doodle },
): PnlCardData | null {
  if (p.value === null || p.gainPct === null || !(p.cost > 0) || !Number.isFinite(p.gainPct)) return null;
  return {
    symbol: brief?.symbol || p.mint.slice(0, 4),
    name: brief?.name || "",
    mint: p.mint,
    logo: brief?.logo ?? null,
    kind: "position",
    paper: opts.paper,
    pct: p.gainPct,
    put: opts.hide ? null : p.cost,
    worth: opts.hide ? null : p.value,
    unit: p.unit,
    openedAt: p.openedAt,
    closedAt: null,
    ...(opts.doodle ? { doodle: opts.doodle } : {}),
  };
}

/** The sign and size of the percent on the card: +128%, -34.5%. */
export const pctText = (pct: number): string => fmtChange(pct);

/** How long a position was held, or has been so far: "3d 4h", "5h 12m", "7m", "40s". Null when it opened at no known time. */
export function heldFor(openedAt: number | null, closedAt: number | null, now: number): string | null {
  if (openedAt === null) return null;
  const s = Math.max(0, Math.floor((closedAt ?? now) - openedAt));
  const d = Math.floor(s / 86_400);
  const h = Math.floor((s % 86_400) / 3600);
  const m = Math.floor((s % 3600) / 60);
  if (d > 0) return h > 0 ? `${d}d ${h}h` : `${d}d`;
  if (h > 0) return m > 0 ? `${h}h ${m}m` : `${h}h`;
  if (m > 0) return `${m}m`;
  return `${s}s`;
}

export const CARD_W = 1200;
export const CARD_H = 700;

/** The font families the page uses for headings and for text, read from the page itself (next/font gives them generated names). */
export function pageFonts(): { heading: string; body: string } {
  const read = (cls: string) => {
    const el = document.createElement("span");
    el.className = cls;
    el.style.position = "absolute";
    el.style.visibility = "hidden";
    document.body.appendChild(el);
    const family = getComputedStyle(el).fontFamily;
    el.remove();
    return family || "sans-serif";
  };
  return { heading: read("font-heading"), body: read("font-sans") };
}

function loadLogo(src: string | null): Promise<HTMLImageElement | null> {
  if (!src) return Promise.resolve(null);
  return new Promise((resolve) => {
    const img = new Image();
    img.crossOrigin = "anonymous";
    img.referrerPolicy = "no-referrer";
    img.onload = () => resolve(img);
    img.onerror = () => resolve(null);
    img.src = src;
    setTimeout(() => resolve(null), 4000);
  });
}

/** A token picture's address as the page may draw it: one from another site goes through this site (/api/img), so the canvas is not tainted and the card can be saved. */
export const tokenImageSrc = (src: string | null): string | null => (src && /^https?:\/\//i.test(src) ? `/api/img?u=${encodeURIComponent(src)}` : src);

/** The card's own colours: it looks the same whatever theme the person uses, so a shared picture is always the same. */
const INK = { bg: "#03090b", edge: "#25414a", text: "#f3f8f8", muted: "#8ea4ad", gain: "#12e26d", loss: "#fa0025" };

/** What the person can change about how the card looks. */
export interface PnlCardOptions {
  /** Leave "Paper trade" off the card, so it reads as any other trade. */
  hidePaper?: boolean;
  /** A picture of their own to use as the background (an address the page can read, such as an object URL). */
  background?: string | null;
  /** How an amount is written (the currency the person chose). */
  format?: (amount: number, unit: string) => string;
  /** Show no amounts at all: only the percent and how long it was held. */
  hideValues?: boolean;
  /** What the big number is: the percent (with the amount under it) or the amount (with the percent under it). */
  big?: "percent" | "amount";
  /** The big figure on a filled block of its colour. Otherwise (the default) it glows in its colour. */
  solid?: boolean;
  /** The colour of a gain, as `#rrggbb`: the person's accent. The brand's mint when not given. */
  gain?: string;
  /** The colour of a loss, as `#rrggbb`. The app's red when not given. */
  loss?: string;
  /** The card's accent (`#rrggbb`): its inner border, doodles and diagonal lines. When not given it follows the result: the gain colour or the loss colour. */
  accent?: string;
  /** Leave the token's picture off: the ticker starts at the edge. */
  hideLogo?: boolean;
  /** Leave off the inner border with the cut corners. */
  hideFrame?: boolean;
  /** Leave off the doodles on the right. */
  hideDoodles?: boolean;
  /** A slow flash across the big figure once each run of the movement (for a moving card with no video behind it). */
  shine?: boolean;
  /** Who shared it, at the foot of the card: their name (or short wallet address) and their picture (an address the page can read). Null leaves it off. */
  who?: { name: string; picture: string | null } | null;
}

/** `#rrggbb` at an opacity, for the glows. */
const alpha = (hex: string, a: number) => `rgba(${parseInt(hex.slice(1, 3), 16)},${parseInt(hex.slice(3, 5), 16)},${parseInt(hex.slice(5, 7), 16)},${a})`;

/** What a trade made, in its coin: worth minus invested. Null when the amounts are not on the card. */
export const netResult = (d: PnlCardData): number | null => (d.put !== null && d.worth !== null ? d.worth - d.put : null);

/** An amount with its sign: +$5.14, \u2212$1.06. */
export const signed = (n: number, text: string): string => `${n < 0 ? "\u2212" : "+"}${text}`;

/** What the card is drawn over: a picture, or the current frame of a video or an animated picture. */
export interface CardBackground {
  source: CanvasImageSource;
  width: number;
  height: number;
}

/** A card that is ready to draw: its fonts and pictures have loaded, and `paint` draws it (again, for each frame of a moving background). */
export interface CardPainter {
  /** `t` is seconds into the doodles' movement; a still card is drawn at 0, the first frame of it. */
  paint: (background?: CardBackground | null, t?: number) => void;
}

/** One run of the doodles' movement, in seconds: every motion repeats in it, so a recording of one run loops without a jump. */
export const DOODLE_LOOP_S = 5;
/** How long the flash takes to cross the big figure, in seconds, at the start of each run. */
const SHINE_S = 1.8;

/** Gets a card ready on a canvas (1200 x 700): sets its size and waits for the fonts and the token's picture. Nothing is drawn until `paint` is called. */
export async function prepareCard(canvas: HTMLCanvasElement, d: PnlCardData, o: PnlCardOptions = {}): Promise<CardPainter> {
  canvas.width = CARD_W;
  canvas.height = CARD_H;
  const ctx = canvas.getContext("2d");
  if (!ctx) return { paint: () => undefined };
  const { heading, body } = pageFonts();
  try {
    await Promise.all([document.fonts.load(`700 80px ${heading}`), document.fonts.load(`400 24px ${body}`), document.fonts.load(`700 24px ${body}`)]);
  } catch {
    /* the fallback font is used */
  }
  const [logo, mark, wordmark, face] = await Promise.all([loadLogo(tokenImageSrc(d.logo)), loadLogo(brandSvg(MARK, "#39d6a3")), loadLogo(brandSvg(WORDMARK, INK.text)), loadLogo(o.who?.picture ?? null)]);
  const paint = (bg?: CardBackground | null, t = 0) => {
    const up = d.pct >= 0;
    const gain = o.gain && /^#[0-9a-f]{6}$/i.test(o.gain) ? o.gain : INK.gain;
    const loss = o.loss && /^#[0-9a-f]{6}$/i.test(o.loss) ? o.loss : INK.loss;
    const accent = up ? gain : loss;
    /** What dresses the card (border, doodles, lines): its own colour, or the result's. */
    const deco = o.accent && /^#[0-9a-f]{6}$/i.test(o.accent) ? o.accent : accent;

    // Ground, a glow of the result's colour from the top right, and the brand's 45-degree lines fading down.
    ctx.fillStyle = INK.bg;
    ctx.fillRect(0, 0, CARD_W, CARD_H);
    if (bg) {
      // The person's own picture or video frame, filling the card, under a dark veil so the words stay readable.
      const k = Math.max(CARD_W / bg.width, CARD_H / bg.height);
      ctx.drawImage(bg.source, (CARD_W - bg.width * k) / 2, (CARD_H - bg.height * k) / 2, bg.width * k, bg.height * k);
      const veil = ctx.createLinearGradient(0, 0, 0, CARD_H);
      veil.addColorStop(0, "rgba(3,9,11,0.55)");
      veil.addColorStop(1, "rgba(3,9,11,0.82)");
      ctx.fillStyle = veil;
      ctx.fillRect(0, 0, CARD_W, CARD_H);
    }
    const glow = ctx.createRadialGradient(CARD_W * 0.92, -40, 0, CARD_W * 0.92, -40, 760);
    glow.addColorStop(0, up ? alpha(gain, 0.28) : alpha(loss, 0.24));
    glow.addColorStop(1, "rgba(0,0,0,0)");
    ctx.fillStyle = glow;
    ctx.fillRect(0, 0, CARD_W, CARD_H);
    const glow2 = ctx.createRadialGradient(0, CARD_H + 40, 0, 0, CARD_H + 40, 520);
    glow2.addColorStop(0, alpha(deco, 0.16));
    glow2.addColorStop(1, "rgba(0,0,0,0)");
    ctx.fillStyle = glow2;
    ctx.fillRect(0, 0, CARD_W, CARD_H);
    ctx.save();
    // The lines show only toward the top right and fade out away from it, so the top left and the bottom are clear.
    const fade = ctx.createRadialGradient(CARD_W, 0, 0, CARD_W, 0, 780);
    fade.addColorStop(0, alpha(deco, 0.26));
    fade.addColorStop(0.55, alpha(deco, 0.08));
    fade.addColorStop(1, alpha(deco, 0));
    ctx.strokeStyle = fade;
    ctx.lineWidth = 1;
    for (let x = -CARD_H; x < CARD_W + CARD_H; x += 26) {
      ctx.beginPath();
      ctx.moveTo(x, CARD_H);
      ctx.lineTo(x + CARD_H, 0);
      ctx.stroke();
    }
    ctx.restore();

    // Doodles on the right: the chain's (or exchange's) mark drawn in the card's accent, a few sizes and turns, with sparkles between.
    const doodle = d.doodle ?? (d.unit === "SOL" ? "solana" : null);
    if (doodle && !o.hideDoodles) {
      const shape = new Path2D(MARKS[doodle]);
      ctx.save();
      ctx.lineJoin = "round";
      ctx.lineCap = "round";
      // Each mark drifts in a small loop and sways, and the sparkles twinkle; each at its own point in the run. All of it repeats every DOODLE_LOOP_S.
      const w = (2 * Math.PI) / DOODLE_LOOP_S;
      DOODLES.forEach((q, i) => {
        const ph = i * 1.3;
        const dx = Math.cos(w * t + ph) * 10;
        const dy = Math.sin(w * t * 2 + ph) * 8;
        const sway = Math.sin(w * t + ph) * 9;
        ctx.save();
        ctx.translate(q.x + dx, q.y + dy);
        ctx.rotate(((q.turn + sway) * Math.PI) / 180);
        const k = q.size / 24;
        ctx.scale(k, k);
        ctx.translate(-12, -12);
        // Filled softly and outlined, so the mark reads as itself rather than as a loose line.
        ctx.fillStyle = alpha(deco, q.a * 0.35);
        ctx.fill(shape);
        ctx.strokeStyle = alpha(deco, q.a);
        ctx.lineWidth = 2.4 / k;
        ctx.stroke(shape);
        ctx.restore();
      });
      SPARKS.forEach((p, i) => {
        const pulse = 0.55 + 0.45 * Math.sin(w * t * 3 + i * 2.1);
        const r = p.r * (0.6 + 0.4 * pulse);
        ctx.strokeStyle = alpha(deco, 0.4 * pulse);
        ctx.lineWidth = 2.4;
        ctx.beginPath();
        ctx.moveTo(p.x - r, p.y);
        ctx.lineTo(p.x + r, p.y);
        ctx.moveTo(p.x, p.y - r);
        ctx.lineTo(p.x, p.y + r);
        ctx.stroke();
      });
      ctx.restore();
    }

    // The frame, with the cut corners (top right and bottom left) the app uses.
    const m = 28;
    const cut = 56;
    ctx.beginPath();
    ctx.moveTo(m, m);
    ctx.lineTo(CARD_W - m - cut, m);
    ctx.lineTo(CARD_W - m, m + cut);
    ctx.lineTo(CARD_W - m, CARD_H - m);
    ctx.lineTo(m + cut, CARD_H - m);
    ctx.lineTo(m, CARD_H - m - cut);
    ctx.closePath();
    // In the card's accent (by default the result's colour), the way the app draws a card's cut border, unless they left it off.
    if (!o.hideFrame) {
      ctx.strokeStyle = alpha(deco, 0.6);
      ctx.lineWidth = 2;
      ctx.stroke();
    }

    const pad = 76;
    // Top left: the wordmark; top right: what kind of trade it was.
    ctx.textBaseline = "alphabetic";
    if (mark) ctx.drawImage(mark, pad - 4, 66, 48, 48);
    const nameX = pad + (mark ? 52 : 0);
    if (wordmark) ctx.drawImage(wordmark, nameX, 74, (34 * 1142) / 379, 34);
    else {
      ctx.fillStyle = INK.text;
      ctx.font = `700 34px ${heading}`;
      ctx.fillText("Stryke", nameX, 104);
    }
    ctx.fillStyle = INK.muted;
    ctx.font = `400 24px ${body}`;
    if (d.paper && !o.hidePaper) {
      ctx.textAlign = "right";
      ctx.fillStyle = INK.muted;
      ctx.fillText("Demo trade", CARD_W - pad - 30, 104);
      ctx.textAlign = "left";
    }

    // The token: its picture (or a letter), unless the person left it off, then its ticker and name.
    const ty = 140;
    const size = 72;
    if (!o.hideLogo) {
      const round = Boolean(d.roundLogo);
      const shapePath = () => {
        ctx.beginPath();
        if (round) ctx.arc(pad + size / 2, ty + size / 2, size / 2, 0, Math.PI * 2);
        else ctx.rect(pad, ty, size, size);
      };
      ctx.save();
      shapePath();
      ctx.clip();
      if (logo) {
        ctx.fillStyle = round ? "#0f1a1e" : "#ffffff";
        ctx.fillRect(pad, ty, size, size);
        ctx.drawImage(logo, pad, ty, size, size);
      } else {
        ctx.fillStyle = "#0f1a1e";
        ctx.fillRect(pad, ty, size, size);
        ctx.fillStyle = gain;
        ctx.font = `700 40px ${heading}`;
        ctx.textAlign = "center";
        ctx.fillText((d.symbol[0] ?? "?").toUpperCase(), pad + size / 2, ty + size / 2 + 14);
        ctx.textAlign = "left";
      }
      ctx.restore();
      // A round icon has no frame, as in the app; a square picture keeps its border.
      if (!round) {
        ctx.strokeStyle = INK.edge;
        ctx.lineWidth = 2;
        ctx.strokeRect(pad, ty, size, size);
      }
    }
    const tx = o.hideLogo ? pad : pad + size + 24;
    ctx.fillStyle = INK.text;
    ctx.font = `700 52px ${heading}`;
    // The words are centred on the picture: the ticker alone sits on its middle, and with a name under it the two are centred together.
    const named = Boolean(d.name && d.name !== d.symbol);
    ctx.fillText(d.symbol.slice(0, 12), tx, ty + (named ? 38 : size / 2 + 18));
    if (named) {
      ctx.fillStyle = INK.muted;
      ctx.font = `400 24px ${body}`;
      ctx.fillText(d.name.slice(0, 34), tx, ty + 68);
    }

    // The result in a filled block of its colour (the accent for a gain, red for a loss): the percent or the amount, whichever the person chose (the amount only where
    // amounts are shown). The rest of the card's left column lines up with this block; the right side is left for the glow or the person's own picture.
    const f = o.format ?? ((n: number, u: string) => `${n.toFixed(2)} ${u}`);
    const net = o.hideValues ? null : netResult(d);
    const amountText = net === null ? null : signed(net, f(Math.abs(net), d.unit));
    const bigIsAmount = o.big === "amount" && amountText !== null;
    const bigText = bigIsAmount ? amountText : pctText(d.pct);
    const colW = 600;
    const by = 240;
    const bh = 124;
    if (o.solid) {
      ctx.fillStyle = accent;
      ctx.fillRect(pad, by, colW, bh);
    }
    let bigSize = o.solid ? 96 : 112;
    ctx.font = `700 ${bigSize}px ${heading}`;
    const room = o.solid ? colW - 64 : colW;
    while (ctx.measureText(bigText).width > room && bigSize > 48) {
      bigSize -= 4;
      ctx.font = `700 ${bigSize}px ${heading}`;
    }
    ctx.textBaseline = "middle";
    const bx = o.solid ? pad + 32 : pad - 2;
    const bmid = by + bh / 2 + 4;
    if (o.solid) {
      ctx.fillStyle = INK.bg;
      ctx.fillText(bigText, bx, bmid);
    } else {
      // Neon: the figure in its colour, drawn over two soft glows of the same colour.
      ctx.save();
      ctx.fillStyle = accent;
      ctx.shadowColor = accent;
      for (const blur of [48, 18]) {
        ctx.shadowBlur = blur;
        ctx.fillText(bigText, bx, bmid);
      }
      ctx.restore();
      ctx.fillStyle = accent;
      ctx.fillText(bigText, bx, bmid);
    }
    // The flash: a soft band of light, at a slant, sweeping left to right across the figure (and its block), easing in and out.
    const sweep = ((t % DOODLE_LOOP_S) + DOODLE_LOOP_S) % DOODLE_LOOP_S / SHINE_S;
    if (o.shine && sweep < 1) {
      const e = sweep < 0.5 ? 2 * sweep * sweep : 1 - (-2 * sweep + 2) ** 2 / 2;
      const tw = o.solid ? colW : ctx.measureText(bigText).width;
      const left = o.solid ? pad : bx;
      const cx = left - 120 + e * (tw + 240);
      const band = ctx.createLinearGradient(cx - 90, by + bh, cx + 90, by);
      band.addColorStop(0, "rgba(255,255,255,0)");
      band.addColorStop(0.5, "rgba(255,255,255,0.75)");
      band.addColorStop(1, "rgba(255,255,255,0)");
      ctx.save();
      if (o.solid) {
        ctx.beginPath();
        ctx.rect(pad, by, colW, bh);
        ctx.clip();
        ctx.globalAlpha = 0.5;
        ctx.fillStyle = band;
        ctx.fillRect(pad, by, colW, bh);
        ctx.globalAlpha = 1;
        ctx.fillStyle = INK.bg;
      } else {
        ctx.fillStyle = band;
      }
      ctx.fillText(bigText, bx, bmid);
      ctx.restore();
    }
    ctx.textBaseline = "alphabetic";

    // The figures as rows, the name on the left and the figure on the right: what the trade made (or, with the amount big, the percent), what was put in, what it is
    // worth or was sold for.
    const stats: { label: string; value: string; tint?: boolean }[] = [];
    if (net !== null && amountText !== null) {
      stats.push(bigIsAmount ? { label: "Return", value: pctText(d.pct), tint: true } : { label: "P&L", value: amountText, tint: true });
      stats.push({ label: "Invested", value: f(d.put!, d.unit) });
      stats.push({ label: d.kind === "closed" ? "Sold for" : "Position", value: f(d.worth!, d.unit) });
    }
    stats.slice(0, 4).forEach(({ label, value, tint }, i) => {
      const y = 418 + i * 44;
      ctx.fillStyle = INK.muted;
      ctx.font = `400 28px ${body}`;
      ctx.textAlign = "left";
      ctx.fillText(label, pad + 32, y);
      ctx.fillStyle = tint ? accent : INK.text;
      ctx.font = `700 30px ${body}`;
      ctx.textAlign = "right";
      ctx.fillText(value, pad + colW - 32, y);
    });
    ctx.textAlign = "left";

    // The foot: who shared it (their picture and name, unless left off), then where it is from.
    const fs = 52;
    const fy = CARD_H - 116;
    const mid = fy + fs / 2 + 2;
    let nx = pad;
    ctx.textBaseline = "middle";
    if (o.who) {
      if (face) {
        ctx.fillStyle = "#0f1a1e";
        ctx.fillRect(pad, fy, fs, fs);
        ctx.drawImage(face, pad, fy, fs, fs);
        ctx.strokeStyle = INK.edge;
        ctx.lineWidth = 2;
        ctx.strokeRect(pad, fy, fs, fs);
        nx = pad + fs + 18;
      }
      ctx.fillStyle = INK.text;
      ctx.font = `700 34px ${body}`;
      const name = o.who.name.slice(0, 24);
      ctx.fillText(name, nx, mid);
      nx += ctx.measureText(name).width + 28;
    }
    // A link icon (the app's own, Lucide's "link"), then the site.
    const ic = 26;
    ctx.save();
    ctx.translate(nx, mid - ic / 2);
    ctx.scale(ic / 24, ic / 24);
    ctx.strokeStyle = INK.muted;
    ctx.lineWidth = 2;
    ctx.lineCap = "round";
    ctx.lineJoin = "round";
    for (const d of ["M10 13a5 5 0 0 0 7.54.54l3-3a5 5 0 0 0-7.07-7.07l-1.72 1.71", "M14 11a5 5 0 0 0-7.54-.54l-3 3a5 5 0 0 0 7.07 7.07l1.71-1.71"]) ctx.stroke(new Path2D(d));
    ctx.restore();
    ctx.fillStyle = INK.muted;
    ctx.font = `400 26px ${body}`;
    ctx.fillText(d.link ?? SITE_HOST, nx + ic + 10, mid);
    ctx.textBaseline = "alphabetic";
  };
  return { paint };
}

/** Draws the card once, over a picture the page can read (or none). Resolves when it is on the canvas. */
export async function drawPnlCard(canvas: HTMLCanvasElement, d: PnlCardData, o: PnlCardOptions = {}): Promise<void> {
  const [painter, picture] = await Promise.all([prepareCard(canvas, d, o), loadLogo(o.background ?? null)]);
  painter.paint(picture ? { source: picture, width: picture.width, height: picture.height } : null);
}
