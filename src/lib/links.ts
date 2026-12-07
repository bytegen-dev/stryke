import type { ChainId } from "./chain/chains.ts";

/** This app's own repository (the GitHub link in the sidebar and the mobile header). */
export const REPO_URL = "https://github.com/bytegen-dev/replay";

/** The site's address as people read it, on anything shared away from the app (the foot of a P&L card). */
export const SITE_HOST = "stryke.markets";

/** Where Replay's own site is when nothing is set. */
export const DEFAULT_LANDING_URL = "https://replay.money";

/** The address of Replay's site (not this app's) from what was set: an http or https address without a trailing slash, else the default. */
export function landingUrlFrom(raw: string | undefined): string {
  const v = (raw ?? "").trim().replace(/\/+$/, "");
  return /^https?:\/\/[^\s/]+(\/[^\s]*)?$/.test(v) ? v : DEFAULT_LANDING_URL;
}

/** Replay's site, where the docs and the recap live. Set NEXT_PUBLIC_LANDING_URL to change it (for example to a local copy). It is a different site from this app's own address (NEXT_PUBLIC_SITE_URL). */
export const LANDING_URL = landingUrlFrom(process.env.NEXT_PUBLIC_LANDING_URL);

/** Where Replay's documentation lives. The CoTrader and Replay share one set of docs; these are the pages the app points to. */
export const DOCS = `${LANDING_URL}/docs`;
export const docsUrl = (path = "") => `${DOCS}${path}`;

/** Replay's recap for a wallet: it opens straight into that wallet's scan, what it made and what every sell left on the table. */
export const recapUrl = (wallet: string) => `${LANDING_URL}/recap?wallet=${encodeURIComponent(wallet)}`;

export const DOC_PAGES = {
  overview: docsUrl("/cotrader"),
  safety: docsUrl("/cotrader/safety"),
  watching: docsUrl("/cotrader/watching"),
  scorecard: docsUrl("/cotrader/call-scorecard"),
  tokens: docsUrl("/cotrader/tokens"),
  settings: docsUrl("/cotrader/settings"),
  connections: docsUrl("/cotrader/connections"),
  paper: docsUrl("/cotrader/paper-trading"),
} as const;

/** Bubblemaps' embeddable map: the id Bubblemaps gave this site for its embed (public: it is in the page's own markup), and the chains it draws, by the name it uses for each. */
export const BUBBLEMAPS_PARTNER_ID = "QHOcIgiojGF5sCYInGwR";
const BUBBLEMAPS_CHAIN: Partial<Record<ChainId, string>> = { solana: "solana", ethereum: "eth", base: "base", bnb: "bsc", arbitrum: "arbitrum" };

/** InsightX's embeddable map (Atlas): the embed id InsightX gave this site (public: it is in the page's own markup). Only Solana is used: its names for other chains are not known here. */
export const INSIGHTX_EMBED_ID = "PVv38vqwDQVJ11";

/** The map to show for a token: InsightX's on Solana, Bubblemaps' on the other chains it draws (null where neither does), with the name of who draws it. */
export function bubbleMap(chain: ChainId, address: string): { src: string; source: "InsightX" | "Bubblemaps" } | null {
  if (chain === "solana") return { src: `https://embed.insightx.network/atlas/sol/${encodeURIComponent(address)}?embed_id=${INSIGHTX_EMBED_ID}`, source: "InsightX" };
  const src = bubbleMapUrl(chain, address);
  return src ? { src, source: "Bubblemaps" } : null;
}

/** The address of Bubblemaps' map for a token, or null on a chain it does not draw. */
export function bubbleMapUrl(chain: ChainId, address: string): string | null {
  const name = BUBBLEMAPS_CHAIN[chain];
  return name ? `https://iframe.bubblemaps.io/map?address=${encodeURIComponent(address)}&chain=${name}&partnerId=${BUBBLEMAPS_PARTNER_ID}` : null;
}
