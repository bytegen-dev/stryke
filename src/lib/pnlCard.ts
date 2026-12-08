import type { ChainId } from "./chain/chains.ts";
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
  /** What the two figures are called, when not "Invested" and "Position"/"Sold for" (a wallet's P&L: what it was worth at the start, and now). */
  labels?: { put: string; worth: string };
  /** The site address at the foot: stryke.markets, or a page of it (stryke.markets/perps). */
  link?: string;
  /** The picture is a round icon (a perps market's, as the app shows it in a circle): drawn in a dark circle instead of a white square. */
  roundLogo?: boolean;
  /** Whose marks are doodled on the right: Hyperliquid's for perps. When not given, Solana's for a trade in SOL, and none otherwise. */
  doodle?: Doodle;
}

/** A chain or exchange whose mark can be doodled on the card. */
export type Doodle = ChainId | "hyperliquid" | "polymarket";

/** The chain a coin says it is on, for a card that is not told: SOL is Solana, BNB is BNB Chain, HYPE is Elysium. ETH runs on several chains, so it is left to the card to say. */
const DOODLE_OF_UNIT: Record<string, Doodle> = { SOL: "solana", BNB: "bnb", HYPE: "elysium" };
export const doodleOf = (c: { doodle?: Doodle; unit: string }): Doodle | null => c.doodle ?? DOODLE_OF_UNIT[c.unit] ?? null;

/** The marks, as 24-unit paths (from web3icons, the app's icon set), drawn as outlines. */
const MARKS: Record<Doodle, string> = {
  polymarket: "M12.695 0.417c-4.813 1.379 -8.77 2.51 -8.792 2.515l-0.042 0.009l0 6.036l0 6.034l0.042 0.013c0.143 0.045 17.543 5.02 17.547 5.017c0.004 -0.002 0.004 -4.982 0.002 -11.067l-0.005 -11.06l-8.752 2.503zm7.065 3.447c0 3.499 -0.002 3.683 -0.031 3.676c-0.289 -0.078 -12.812 -3.667 -12.821 -3.676c-0.013 -0.011 12.754 -3.676 12.821 -3.681c0.029 -0.002 0.031 0.184 0.031 3.681zm-7.693 3.259c3.566 1.02 6.48 1.855 6.478 1.857c-0.007 0.007 -12.886 3.69 -12.937 3.701l-0.051 0.009l0 -3.71c0 -2.041 0.005 -3.71 0.014 -3.71c0.007 -0 2.929 0.834 6.494 1.853zm7.693 6.973l0 3.683l-0.049 -0.009c-0.029 -0.005 -2.918 -0.83 -6.424 -1.833c-3.504 -1.003 -6.379 -1.824 -6.386 -1.824c-0.007 -0 -0.007 -0.005 0 -0.013c0.009 -0.011 12.803 -3.681 12.846 -3.685c0.007 -0.002 0.013 1.657 0.013 3.681z",
  solana: "M18.413 7.903a.62.62 0 0 1-.411.162H3.58c-.512 0-.77-.585-.416-.928l2.369-2.283a.6.6 0 0 1 .41-.17H20.42c.517 0 .77.591.41.935zm0 11.255a.62.62 0 0 1-.411.157H3.58c-.512 0-.77-.58-.416-.922l2.369-2.29a.6.6 0 0 1 .41-.163H20.42c.517 0 .77.585.41.928zm0-8.686a.62.62 0 0 0-.411-.157H3.58c-.512 0-.77.58-.416.922l2.369 2.29a.6.6 0 0 0 .41.163H20.42c.517 0 .77-.585.41-.928z",
  hyperliquid: "M21 11.937a9.4 9.4 0 0 1-.901 4.112c-.867 1.863-2.947 3.387-4.846 1.765-1.55-1.322-1.837-4.005-4.157-4.398-3.07-.361-3.145 3.092-5.15 3.482-2.236.44-2.978-3.206-2.945-4.862s.487-3.984 2.43-3.984c2.236 0 2.386 3.283 5.224 3.105 2.81-.186 2.86-3.602 4.696-5.064 1.585-1.264 3.448-.337 4.381 1.184.865 1.406 1.245 3.057 1.265 4.66z",
  ethereum: "M12 3v6.652l5.625 2.516zm0 0-5.625 9.166L12 9.652zm0 13.478V21l5.625-7.785zM12 21v-4.522l-5.625-3.263zm12 15.43 5.625-3.263L12 9.652zm-5.625-3.263L12 15.43V9.652zm12 15.43-5.625-3.262L12 3l5.625 9.166zm-5.25-3.528 5.162-8.41v6.115zm-.077.229 5.239-2.327v5.364zm5.418-2.327v5.364l5.233-3.037zm0-.197 5.162 2.295-5.162-8.41zm12 16.407-5.625-3.195L12 21l5.625-7.789zm-4.995-2.633 4.906 2.79v4.005zm5.085 2.79v4.005l4.904-6.795zM24 0H0v24h24zM12 4v5.912l5 2.237zm12 4-5 8.148 5-2.235zM12 15.98V20l5-6.92zM12 20v-4.02l-5-2.9zm12 15.049 5-2.9-5-2.236zm7 12.149 5 2.9V9.913zm12 15.048-5-2.9L12 4l5 8.148zm-4.67-3.136 4.588-7.475v5.435zm-.068.204 4.656-2.068v4.768zm4.816-2.068v4.768l4.653-2.7zm0-.176 4.588 2.04-4.588-7.475zm12 15.917-5-2.84L12 20l5-6.924zm-4.44-2.341 4.36 2.48v3.56zm4.519 2.48v3.56l4.36-6.04zM0 0h24v24H0z",
  base: "M3 4.706c0-.585 0-.877.11-1.101.106-.215.28-.39.496-.495C3.83 3 4.122 3 4.706 3h14.588c.585 0 .876 0 1.101.11.215.105.389.28.494.495.111.225.111.517.111 1.101v14.588c0 .585 0 .876-.11 1.101-.106.215-.28.389-.495.494-.225.111-.517.111-1.101.111H4.706c-.585 0-.876 0-1.101-.11a1.08 1.08 0 0 1-.494-.495C3 20.17 3 19.878 3 19.294zM24 0H0v24h24zM4 5.517c0-.52 0-.78.098-.98a.96.96 0 0 1 .44-.44C4.738 4 4.998 4 5.517 4h12.966c.52 0 .78 0 .98.098a.97.97 0 0 1 .439.44c.098.2.098.46.098.979v12.966c0 .52 0 .78-.098.98a.96.96 0 0 1-.44.439c-.2.098-.46.098-.979.098H5.517c-.52 0-.78 0-.98-.098a.96.96 0 0 1-.439-.44C4 19.263 4 19.002 4 18.484zM0 0h24v24H0z",
  bnb: "M7.09 5.755 12 3l4.91 2.755-1.8 1.02L12 5.035l-3.105 1.74zm9.82 3.48-1.8-1.02L12 9.955l-3.105-1.74-1.805 1.02v2.035l3.1 1.74v3.475l1.81 1.02 1.805-1.02V13.01l3.105-1.74zm0 5.515v-2.04l-1.8 1.02v2.035zm1.285.72-3.105 1.735v2.04l4.91-2.76v-5.51l-1.805 1.015zM16.39 7.495l1.8 1.02v2.035L20 9.535v-2.04l-1.805-1.02L16.39 7.5zm-6.2 10.45v2.035L12 21l1.805-1.02v-2.03L12 18.965l-1.805-1.02zm-3.1-3.2 1.8 1.02V13.73l-1.8-1.02v2.04zm3.1-7.25L12 8.515l1.805-1.02L12 6.475 10.195 7.5zm-4.385 1.02 1.805-1.02-1.8-1.02L4 7.5v2.04l1.805 1.015zm0 3.475L4 10.975v5.51l4.91 2.76V17.2l-3.1-1.735v-3.48zM24 0H0v24h24zM7.635 6.449 12 4l4.364 2.449-1.6.907L12 5.809 9.24 7.356zm8.73 3.093-1.6-.906L12 10.182 9.24 8.636l-1.605.906v1.81l2.756 1.546v3.089l1.609.906 1.604-.906v-3.09l2.76-1.546zm0 4.903V12.63l-1.6.907v1.809zm1.141.64-2.76 1.542v1.813l4.365-2.453v-4.898l-1.605.902zm-1.604-7.09 1.6.907v1.81l1.609-.903V7.996l-1.605-.907L15.902 8zm-5.511 9.29v1.808L12 20l1.604-.907V17.29l-1.604.9-1.605-.907zM7.635 14.44l1.6.907v-1.81l-1.6-.906v1.813zm2.756-6.444L12 8.902l1.604-.906L12 7.089 10.395 8zm-3.898.906 1.605-.906-1.6-.907L4.888 8v1.813l1.605.903zm0 3.09-1.604-.903v4.898l4.364 2.453v-1.818L6.498 15.08v-3.093zM0 0h24v24H0z",
  arbitrum: "m13.353 13.368-.885 2.39a.3.3 0 0 0 0 .205l1.523 4.112 1.76-1.001-2.113-5.706a.152.152 0 0 0-.285 0m1.774-4.019a.152.152 0 0 0-.285 0l-.885 2.39a.3.3 0 0 0 0 .205l2.494 6.732 1.761-1.001zM11.998 4.115a.3.3 0 0 1 .126.033l6.715 3.818a.25.25 0 0 1 .126.214v7.635c0 .089-.048.17-.126.214l-6.715 3.819a.25.25 0 0 1-.126.032.3.3 0 0 1-.125-.032l-6.715-3.815a.25.25 0 0 1-.126-.215V8.182c0-.089.048-.17.126-.215l6.715-3.818a.26.26 0 0 1 .125-.034m0-1.115c-.238 0-.478.06-.692.183L4.593 7A1.36 1.36 0 0 0 3.9 8.182v7.635c0 .487.264.938.693 1.181l6.714 3.819a1.41 1.41 0 0 0 1.386 0l6.714-3.818a1.36 1.36 0 0 0 .693-1.182V8.182A1.36 1.36 0 0 0 19.407 7l-6.716-3.817A1.4 1.4 0 0 0 11.998 3m7.559 18.685.617-1.666 1.244 1.018-1.163 1.046zm3.874-11.05H9.731a.3.3 0 0 0-.285.197l-3.649 9.852 1.761 1.001 4.018-10.849a.15.15 0 0 0-.143-.2M14.412 7.635h-1.703a.3.3 0 0 0-.284.197l-4.167 11.25 1.761 1 4.535-12.246a.15.15 0 0 0-.142-.2M24 0H0v24h24zm13.203 13.216-.787 2.124a.27.27 0 0 0 0 .183l1.354 3.655 1.565-.89-1.879-5.072c-.042-.117-.21-.117-.253 0m1.577-3.573a.135.135 0 0 0-.253 0l-.787 2.124a.27.27 0 0 0 0 .183l2.217 5.985 1.565-.89zM11.999 4.991a.24.24 0 0 1 .111.03l5.969 3.393a.22.22 0 0 1 .112.19v6.787a.22.22 0 0 1-.112.19l-5.969 3.395a.2.2 0 0 1-.111.029.24.24 0 0 1-.113-.03l-5.968-3.39a.22.22 0 0 1-.112-.19v-6.79a.22.22 0 0 1 .112-.19l5.969-3.393a.23.23 0 0 1 .111-.03m0-.991c-.213 0-.426.054-.616.163L5.416 7.556a1.21 1.21 0 0 0-.616 1.05v6.787c0 .433.234.834.616 1.05l5.968 3.394a1.25 1.25 0 0 0 1.232 0l5.968-3.394a1.21 1.21 0 0 0 .616-1.05V8.606a1.21 1.21 0 0 0-.616-1.05l-5.97-3.393A1.24 1.24 0 0 0 11.998 4m8.052 17.943.55-1.482 1.105.905-1.034.93zm3.445-9.823H9.984a.27.27 0 0 0-.254.175l-3.243 8.757 1.565.89L11.623 8.3a.132.132 0 0 0-.127-.179M14.144 8.12h-1.513a.27.27 0 0 0-.253.175l-3.704 10 1.565.89 4.032-10.886a.133.133 0 0 0-.127-.179M0 0h24v24H0z",
  robinhood: "M5.104 21h.399c.072 0 .145-.036.169-.096 3.009-7.632 6.283-11.412 8.337-13.675.085-.097.049-.169-.072-.169h-3.673a.42.42 0 0 0-.339.169l-2.634 3.25c-.387.481-.483.927-.483 1.565v3.322c-.858 2.396-1.402 4.02-1.8 5.49-.025.093.011.144.096.144M18.359 3.485c-.568-.602-3.13-.626-4.314-.169a2.3 2.3 0 0 0-.592.35 31 31 0 0 0-2.5 2.383c-.085.084-.05.168.072.168h4.072c.374 0 .592.217.592.59v4.575c0 .12.097.156.169.048l2.453-3.19c.399-.518.52-.674.628-1.397.145-1.059.06-2.684-.58-3.358m-5.256 12.134 1.68-2.757a.5.5 0 0 0 .048-.216V8.047c0-.12-.085-.168-.17-.072-2.525 2.805-4.494 5.754-6.319 9.305-.046.09.012.169.121.133l3.77-1.156c.425-.13.665-.3.87-.638M24 0H0v24h24zM5.597 20h.37c.067 0 .134-.032.157-.086C8.918 13.13 11.958 9.77 13.866 7.76c.078-.086.045-.15-.068-.15h-3.41a.4.4 0 0 0-.315.15l-2.446 2.889c-.359.428-.448.824-.448 1.39v2.954c-.797 2.13-1.302 3.574-1.672 4.88-.023.083.011.128.09.128M17.905 4.43c-.527-.534-2.906-.555-4.006-.149a2.2 2.2 0 0 0-.55.31 28 28 0 0 0-2.322 2.12c-.079.074-.045.149.067.149h3.782c.347 0 .55.193.55.524v4.066c0 .107.09.14.156.043l2.278-2.835c.37-.46.483-.6.584-1.242.134-.941.056-2.386-.54-2.985m-4.88 10.787 1.559-2.45a.4.4 0 0 0 .045-.193V8.486c0-.107-.079-.15-.157-.064-2.345 2.493-4.174 5.115-5.868 8.272-.043.079.01.15.112.117l3.5-1.027c.395-.116.618-.268.808-.567M0 0h24v24H0z",
  elysium: "M21 11.937a9.4 9.4 0 0 1-.901 4.112c-.867 1.863-2.947 3.387-4.846 1.765-1.55-1.322-1.837-4.005-4.157-4.398-3.07-.361-3.145 3.092-5.15 3.482-2.236.44-2.978-3.206-2.945-4.862s.487-3.984 2.43-3.984c2.236 0 2.386 3.283 5.224 3.105 2.81-.186 2.86-3.602 4.696-5.064 1.585-1.264 3.448-.337 4.381 1.184.865 1.406 1.245 3.057 1.265 4.66zM24 0H0v24h24zM20 11.942a9 9 0 0 1-.8 3.795c-.772 1.72-2.62 3.127-4.309 1.63-1.377-1.22-1.632-3.698-3.695-4.06-2.729-.333-2.795 2.854-4.578 3.214-1.987.407-2.646-2.96-2.617-4.488.03-1.529.433-3.678 2.16-3.678 1.987 0 2.121 3.031 4.644 2.867 2.498-.172 2.542-3.325 4.174-4.675 1.408-1.166 3.065-.311 3.894 1.093.769 1.298 1.107 2.822 1.124 4.302zM0 0h24v24H0z",
};

/**
 * A mark's outline for drawing. The icon set draws some marks (BNB Chain, Ethereum, Base, Robinhood, Hyperliquid's second mark) as a cut-out of a full 24 by 24 square, so the path
 * holds that square too; filled that makes the mark, but outlined the square shows as a frame around it. The square is left out here.
 */
export const markOutline = (doodle: Doodle): string => MARKS[doodle].replace(/M0 0h24v24H0z|M24 0H0v24h24z/g, "");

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
  p: { mint: string; cost: number; value: number | null; gainPct: number | null; openedAt: number; unit: string; /** The chain it is on, whose marks are doodled on the card. */ chain?: ChainId },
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
    ...(opts.doodle ?? p.chain ? { doodle: (opts.doodle ?? p.chain) as Doodle } : {}),
  };
}

/** The windows a wallet's P&L is read over, as the card names them. */
/** The card is drawn on a canvas, so its words are set here by the screen that shows it (from next-intl), keyed by the English text. Without them the English shows. */
const WORDS: Record<string, string> = {};
export const CARD_WORDS = ["Return", "P&L", "Invested", "Position", "Sold for", "Worth now", "Started at", "Now", "Open positions", "Last 24 hours", "Last 7 days", "Last 30 days", "Demo trade", "Long", "Short"] as const;
export function setCardWords(words: Record<string, string>) {
  for (const k of Object.keys(WORDS)) delete WORDS[k];
  Object.assign(WORDS, words);
}
/** A word on the card in the person's language. A name like "Long 5x" has its first word translated. */
const word = (text: string): string => WORDS[text] ?? text.replace(/^(Long|Short)(?= )/, (m) => WORDS[m] ?? m);

const RANGE_NAME: Record<string, string> = { "24h": "Last 24 hours", "7d": "Last 7 days", "30d": "Last 30 days" };

/**
 * A card for a whole wallet's P&L. `result` is what it made (in `unit`) and `base` what that is measured against: for a window, what the wallet was worth when it began (worth now minus
 * the result, so a deposit or withdrawal in the window moves it); for the open positions, what they cost. Null when there is nothing to show a percent of.
 */
export function walletCard(
  w: { label: string; address: string; unit: string; chain?: ChainId },
  p: { result: number; base: number; view: "window" | "open"; range: string },
  opts: { hide: boolean },
): PnlCardData | null {
  if (!Number.isFinite(p.result) || !(p.base > 0)) return null;
  const pct = (p.result / p.base) * 100;
  if (!Number.isFinite(pct)) return null;
  return {
    symbol: w.label,
    name: p.view === "open" ? "Open positions" : (RANGE_NAME[p.range] ?? p.range),
    mint: w.address,
    logo: null,
    kind: "position",
    paper: false,
    pct,
    put: opts.hide ? null : p.base,
    worth: opts.hide ? null : p.base + p.result,
    unit: w.unit,
    openedAt: null,
    closedAt: null,
    labels: p.view === "open" ? { put: "Invested", worth: "Worth now" } : { put: "Started at", worth: "Now" },
    ...(w.chain ? { doodle: w.chain as Doodle } : {}),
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
    const doodle = doodleOf(d);
    if (doodle && !o.hideDoodles) {
      const shape = new Path2D(markOutline(doodle));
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
      ctx.fillText(word("Demo trade"), CARD_W - pad - 30, 104);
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
      ctx.fillText(word(d.name).slice(0, 34), tx, ty + 68);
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
      stats.push(bigIsAmount ? { label: word("Return"), value: pctText(d.pct), tint: true } : { label: word("P&L"), value: amountText, tint: true });
      stats.push({ label: word(d.labels?.put ?? "Invested"), value: f(d.put!, d.unit) });
      stats.push({ label: word(d.labels?.worth ?? (d.kind === "closed" ? "Sold for" : "Position")), value: f(d.worth!, d.unit) });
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
