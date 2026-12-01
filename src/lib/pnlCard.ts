import { ago } from "./ago.ts";
import { fmtChange } from "./tokens/format.ts";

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
}

/** A position, as the card for it, or null when it has no cost to measure a gain from (received free) or no price. */
export function positionCard(
  p: { mint: string; cost: number; value: number | null; gainPct: number | null; openedAt: number; unit: string },
  brief: { symbol?: string; name?: string; logo?: string | null } | undefined,
  opts: { paper: boolean; hide: boolean },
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
  };
}

/** The sign and size of the percent on the card: +128%, -34.5%. */
export const pctText = (pct: number): string => fmtChange(pct);

/** How long a position was held, in words: "3 days", "5 hours", "just now". Null when either time is missing. */
export function heldFor(openedAt: number | null, closedAt: number | null, now: number): string | null {
  if (openedAt === null) return null;
  const text = ago(openedAt, closedAt ?? now).replace(" ago", "");
  return text;
}

export const CARD_W = 1200;
export const CARD_H = 630;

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
const INK = { bg: "#03090b", edge: "#25414a", text: "#f3f8f8", muted: "#8ea4ad", gain: "#39d6a3", loss: "#fb7185", teal: "#69aac1" };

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
}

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
  paint: (background?: CardBackground | null) => void;
}

/** Gets a card ready on a canvas (1200 x 630): sets its size and waits for the fonts and the token's picture. Nothing is drawn until `paint` is called. */
export async function prepareCard(canvas: HTMLCanvasElement, d: PnlCardData, o: PnlCardOptions = {}, now = Math.floor(Date.now() / 1000)): Promise<CardPainter> {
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
  const [logo, mark] = await Promise.all([loadLogo(tokenImageSrc(d.logo)), loadLogo("/replay-mark.svg")]);
  const paint = (bg?: CardBackground | null) => {
    const up = d.pct >= 0;
    const accent = up ? INK.gain : INK.loss;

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
    glow.addColorStop(0, up ? "rgba(57,214,163,0.28)" : "rgba(251,113,133,0.24)");
    glow.addColorStop(1, "rgba(0,0,0,0)");
    ctx.fillStyle = glow;
    ctx.fillRect(0, 0, CARD_W, CARD_H);
    const glow2 = ctx.createRadialGradient(0, CARD_H + 40, 0, 0, CARD_H + 40, 520);
    glow2.addColorStop(0, "rgba(105,170,193,0.2)");
    glow2.addColorStop(1, "rgba(0,0,0,0)");
    ctx.fillStyle = glow2;
    ctx.fillRect(0, 0, CARD_W, CARD_H);
    ctx.save();
    // The lines show only toward the top right and fade out away from it, so the top left and the bottom are clear.
    const fade = ctx.createRadialGradient(CARD_W, 0, 0, CARD_W, 0, 780);
    fade.addColorStop(0, "rgba(105,170,193,0.26)");
    fade.addColorStop(0.55, "rgba(105,170,193,0.08)");
    fade.addColorStop(1, "rgba(105,170,193,0)");
    ctx.strokeStyle = fade;
    ctx.lineWidth = 1;
    for (let x = -CARD_H; x < CARD_W + CARD_H; x += 26) {
      ctx.beginPath();
      ctx.moveTo(x, CARD_H);
      ctx.lineTo(x + CARD_H, 0);
      ctx.stroke();
    }
    ctx.restore();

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
    ctx.strokeStyle = INK.edge;
    ctx.lineWidth = 2;
    ctx.stroke();

    const pad = 76;
    // Top left: the wordmark; top right: what kind of trade it was.
    ctx.textBaseline = "alphabetic";
    if (mark) ctx.drawImage(mark, pad - 4, 66, 48, 48);
    ctx.fillStyle = INK.text;
    ctx.font = `700 34px ${heading}`;
    ctx.fillText("Replay", pad + (mark ? 54 : 0), 104);
    ctx.fillStyle = INK.muted;
    ctx.font = `400 24px ${body}`;
    const what = d.kind === "closed" ? "Sold" : "Open position";
    const tag = d.paper && !o.hidePaper ? `Paper trade · ${what}` : what;
    ctx.textAlign = "right";
    ctx.fillStyle = INK.muted;
    ctx.fillText(tag, CARD_W - pad - 30, 104);
    ctx.textAlign = "left";

    // The token: its picture (or a letter), its ticker and name.
    const ty = 150;
    const size = 84;
    ctx.save();
    ctx.beginPath();
    ctx.rect(pad, ty, size, size);
    ctx.clip();
    if (logo) {
      ctx.fillStyle = "#ffffff";
      ctx.fillRect(pad, ty, size, size);
      ctx.drawImage(logo, pad, ty, size, size);
    } else {
      ctx.fillStyle = "#0f1a1e";
      ctx.fillRect(pad, ty, size, size);
      ctx.fillStyle = INK.teal;
      ctx.font = `700 46px ${heading}`;
      ctx.textAlign = "center";
      ctx.fillText((d.symbol[0] ?? "?").toUpperCase(), pad + size / 2, ty + size / 2 + 16);
      ctx.textAlign = "left";
    }
    ctx.restore();
    ctx.strokeStyle = INK.edge;
    ctx.lineWidth = 2;
    ctx.strokeRect(pad, ty, size, size);
    ctx.fillStyle = INK.text;
    ctx.font = `700 56px ${heading}`;
    // The words are centred on the picture: the ticker alone sits on its middle, and with a name under it the two are centred together.
    const named = Boolean(d.name && d.name !== d.symbol);
    ctx.fillText(d.symbol.slice(0, 12), pad + size + 28, ty + (named ? 44 : size / 2 + 20));
    if (named) {
      ctx.fillStyle = INK.muted;
      ctx.font = `400 26px ${body}`;
      ctx.fillText(d.name.slice(0, 34), pad + size + 28, ty + 78);
    }

    // The big number: the percent or the amount, whichever the person chose (the amount only where amounts are shown), and the other under it as the first of the figures.
    const f = o.format ?? ((n: number, u: string) => `${n.toFixed(2)} ${u}`);
    const net = o.hideValues ? null : netResult(d);
    const amountText = net === null ? null : signed(net, f(Math.abs(net), d.unit));
    const bigIsAmount = o.big === "amount" && amountText !== null;
    const bigText = bigIsAmount ? amountText : pctText(d.pct);
    ctx.fillStyle = accent;
    let bigSize = 168;
    ctx.font = `700 ${bigSize}px ${heading}`;
    while (ctx.measureText(bigText).width > CARD_W - 2 * pad && bigSize > 70) {
      bigSize -= 6;
      ctx.font = `700 ${bigSize}px ${heading}`;
    }
    ctx.fillText(bigText, pad - 4, 424);

    // The figures: what the trade made (or, with the amount big, the percent), what was invested, what it is worth or was sold for, and how long it was held.
    const stats: { label: string; value: string; tint?: boolean }[] = [];
    if (net !== null && amountText !== null) {
      stats.push(bigIsAmount ? { label: "Return", value: pctText(d.pct), tint: true } : { label: "P&L", value: amountText, tint: true });
      stats.push({ label: "Invested", value: f(d.put!, d.unit) });
      stats.push({ label: d.kind === "closed" ? "Sold for" : "Worth now", value: f(d.worth!, d.unit) });
    }
    const held = heldFor(d.openedAt, d.closedAt, now);
    if (held) stats.push({ label: d.kind === "closed" ? "Held for" : "Held", value: held });
    let x = pad;
    for (const { label, value, tint } of stats) {
      ctx.fillStyle = INK.muted;
      ctx.font = `400 24px ${body}`;
      ctx.fillText(label, x, 486);
      ctx.fillStyle = tint ? accent : INK.text;
      ctx.font = `700 38px ${body}`;
      ctx.fillText(value, x, 532);
      x += Math.max(ctx.measureText(value).width, ctx.measureText(label).width) + 56;
    }

    // The foot: where it is from.
    ctx.fillStyle = INK.muted;
    ctx.font = `400 22px ${body}`;
    ctx.textAlign = "right";
    ctx.fillText("app.replay.money", CARD_W - pad - 30, CARD_H - 52);
    ctx.textAlign = "left";
  };
  return { paint };
}

/** Draws the card once, over a picture the page can read (or none). Resolves when it is on the canvas. */
export async function drawPnlCard(canvas: HTMLCanvasElement, d: PnlCardData, o: PnlCardOptions = {}, now = Math.floor(Date.now() / 1000)): Promise<void> {
  const [painter, picture] = await Promise.all([prepareCard(canvas, d, o, now), loadLogo(o.background ?? null)]);
  painter.paint(picture ? { source: picture, width: picture.width, height: picture.height } : null);
}
