import type { ChainId } from "./chain/chains.ts";

/** This app's own repository (the GitHub link in the sidebar and the mobile header). */
export const REPO_URL = "https://github.com/bytegen-dev/stryke";

/** The site's address as people read it, on anything shared away from the app (the foot of a P&L card). */
export const SITE_HOST = "stryke.markets";

/** Where the terms are when nothing is set: the earlier site, until Stryke has a terms page of its own. */
export const DEFAULT_LANDING_URL = "https://replay.money";

/** The address of the site with the terms (not this app's) from what was set: an http or https address without a trailing slash, else the default. */
export function landingUrlFrom(raw: string | undefined): string {
  const v = (raw ?? "").trim().replace(/\/+$/, "");
  return /^https?:\/\/[^\s/]+(\/[^\s]*)?$/.test(v) ? v : DEFAULT_LANDING_URL;
}

/** The site with the terms. Set NEXT_PUBLIC_LANDING_URL to change it (for example to a local copy). It is a different site from this app's own address (NEXT_PUBLIC_SITE_URL). */
export const LANDING_URL = landingUrlFrom(process.env.NEXT_PUBLIC_LANDING_URL);

/** Stryke's own guides, on its site. */
export const DOCS = "https://stryke.markets/docs";
export const docsUrl = (path = "") => `${DOCS}${path}`;

export const DOC_PAGES = {
  overview: docsUrl(),
  safety: docsUrl("/safety"),
  watching: docsUrl("/wallets"),
  scorecard: docsUrl("/research/calls"),
  tokens: docsUrl("/research/tokens"),
  settings: docsUrl("/account"),
  connections: docsUrl("/roadmap"),
  paper: docsUrl("/trading/demo"),
} as const;

/** InsightX's embeddable map (Atlas): the embed id InsightX gave this site (public: it is in the page's own markup), and the chains it draws, by the name it uses for each. */
export const INSIGHTX_EMBED_ID = "PVv38vqwDQVJ11";
const INSIGHTX_CHAIN: Partial<Record<ChainId, string>> = { solana: "sol", ethereum: "eth", base: "base", bnb: "bsc", arbitrum: "arb" };

/** The address of InsightX's map for a token, or null on a chain it does not draw. */
export function bubbleMapUrl(chain: ChainId, address: string): string | null {
  const name = INSIGHTX_CHAIN[chain];
  return name ? `https://embed.insightx.network/atlas/${name}/${encodeURIComponent(address)}?embed_id=${INSIGHTX_EMBED_ID}` : null;
}
