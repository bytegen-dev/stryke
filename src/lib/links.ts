/** This app's own repository (the GitHub link in the sidebar and the mobile header). */
export const REPO_URL = "https://github.com/bytegen-dev/replay-cotrader";

/** Where Replay's documentation lives. The CoTrader and Replay share one set of docs; these are the pages the app points to. */
export const DOCS = "https://replay.bytegen.dev/docs";
export const docsUrl = (path = "") => `${DOCS}${path}`;

/** Replay's recap for a wallet: it opens straight into that wallet's scan, what it made and what every sell left on the table. */
export const recapUrl = (wallet: string) => `https://replay.bytegen.dev/recap?wallet=${encodeURIComponent(wallet)}`;

export const DOC_PAGES = {
  overview: docsUrl("/cotrader"),
  safety: docsUrl("/cotrader/safety"),
  watching: docsUrl("/cotrader/watching"),
  scorecard: docsUrl("/cotrader/call-scorecard"),
  tokens: docsUrl("/cotrader/tokens"),
  settings: docsUrl("/cotrader/settings"),
  connections: docsUrl("/cotrader/connections"),
} as const;
