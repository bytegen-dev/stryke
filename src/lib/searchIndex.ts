import { DOC_PAGES, DOCS } from "./links.ts";

/**
 * What the search page can find in the app itself: every screen, every setting, the things you can do, the rules, the connections and the docs. The wallets, coins and
 * alerts that belong to the person, and tokens, are added by the search page as it has them. Pure, so it can be tested.
 */

export type Group = "Go to" | "Settings" | "Do" | "Rules" | "Connections" | "Docs";

export interface Entry {
  id: string;
  group: Group;
  title: string;
  /** One line saying what it is or what it does. */
  text: string;
  /** Other words someone might type to find it. */
  keywords?: string;
  href?: string;
  external?: boolean;
  /** Something other than going to an address: "welcome" shows the intro. */
  action?: "welcome" | "agent";
  /** Which icon to draw (the search page maps these). */
  icon: string;
}

const page = (id: string, title: string, text: string, href: string, icon: string, keywords = ""): Entry => ({ id, group: "Go to", title, text, href, icon, keywords });

export const ENTRIES: Entry[] = [
  page("home", "Altar", "Talk to your CoTrader", "/home", "overview", "home chat summon ask start"),
  page("overview", "Dashboard", "Your portfolio, positions, alerts and CoTraders in one place", "/dashboard", "overview", "overview balance today"),
  page("wallets", "Wallets", "Your wallets and the rules you set for each", "/wallets", "wallet", "watch watched wallets tracked rules"),
  page("trades", "Trades", "What your wallets hold now, and the trades they have finished", "/wallets?tab=trades", "swap", "positions history buys sells orders"),
  page("paper", "Demo", "Practice buying and selling with $10,000 of demo dollars at real prices", "/demo", "flask", "practice simulate demo test fake devnet paper trading"),
  page("paper-perps", "Demo perps", "Practice longs and shorts with leverage on Hyperliquid's real markets", "/demo?tab=perps", "flask", "perps perpetuals futures leverage long short hyperliquid margin liquidation stocks practice"),
  page("predict", "Predict", "Buy and sell yes or no on crypto questions, with practice dollars", "/predict", "target", "prediction markets odds bet polymarket kalshi yes no forecast pm-amm"),
  page("movers", "Movers", "Small Solana coins being traded right now, in three sizes", "/movers", "scan", "new coins trending solana low cap memecoin pools liquidity buys sells"),
  page("research", "Research", "See what your swaps cost, where funding differs and how stock tokens are priced.", "/research", "scan", "execution slippage funding rates basis liquidity lp impermanent loss pool tokenized stocks premium rwa backtest"),
  page("journal", "Journal", "Every trade your CoTrader suggested, and how it turned out", "/journal", "journal", "history log record suggestions results win loss notes"),
  page("autopilot", "Autopilot", "Let your CoTrader trade by itself on practice money toward a goal", "/autopilot", "gauge", "auto automatic bot budget target goal agent trades itself practice demo"),
  page("alerts", "Alerts", "Everything your rules have told you", "/alerts", "alerts", "notifications history"),
  page("agents", "Agents", "Create your CoTrader, name it and choose how it speaks", "/agents", "bot", "cotrader personality chat assistant ask character tone"),
  page("calls", "Call scorecard", "How the tokens called in a Telegram chat turned out", "/calls", "scan", "telegram chat calls callers score export"),
  page("connections", "Connections", "Agents and services, API keys and webhooks", "/connections", "plug", "integrations"),
  page("account", "Account", "How you signed in, your plan and your wallet", "/account", "user", "profile sign out logout plan"),
  page("settings", "Settings", "Theme, currency, hide balances and notifications", "/settings", "settings", "preferences"),

  { id: "theme", group: "Settings", title: "Theme", text: "Light, dark, or follow your device", href: "/settings", icon: "palette", keywords: "dark mode light mode appearance colours colors" },
  { id: "contrast", group: "Settings", title: "High contrast", text: "Stronger text, borders and focus rings", href: "/settings", icon: "palette", keywords: "accessibility" },
  { id: "motion", group: "Settings", title: "Reduce animations", text: "Turns off movement across the app", href: "/settings", icon: "palette", keywords: "motion accessibility" },
  { id: "currency", group: "Settings", title: "Currency", text: "Show amounts in dollars, naira, euro and more", href: "/settings", icon: "coins", keywords: "usd ngn eur gbp sol dollars naira fiat" },
  { id: "hide", group: "Settings", title: "Hide balances", text: "Dots instead of amounts, for when others can see your screen", href: "/settings", icon: "eyeoff", keywords: "privacy hide hidden amounts" },
  { id: "popups", group: "Settings", title: "Pop-ups and sound", text: "Messages in the corner of the screen, and the sound with them", href: "/settings", icon: "bell", keywords: "toast in-app alerts volume mute audio chime" },
  { id: "notifications", group: "Settings", title: "Notifications", text: "Get an alert on this device, even when the app is closed", href: "/settings", icon: "bell", keywords: "push alerts phone test" },

  { id: "add-wallet", group: "Do", title: "Add a wallet", text: "The wallet you trade with, or one you wish to track", href: "/wallets?add=1", icon: "wallet", keywords: "watch track connect new address" },
  { id: "upload-chat", group: "Do", title: "Upload a Telegram chat", text: "Score the calls made in a chat export", href: "/calls", icon: "scan", keywords: "scorecard result.json export" },
  { id: "turn-on", group: "Do", title: "Turn on notifications", text: "So an alert reaches you when the app is closed", href: "/settings", icon: "bell", keywords: "push enable" },
  { id: "chat", group: "Do", title: "Chat with your CoTrader", text: "Ask about your wallets, positions, trades and alerts", action: "agent", icon: "chat", keywords: "ask question assistant agent talk" },
  { id: "intro", group: "Do", title: "Show the intro", text: "The short tour of what the CoTrader does", action: "welcome", icon: "help", keywords: "tour welcome help what is here onboarding" },
  { id: "sign-out", group: "Do", title: "Sign out", text: "End this session", href: "/account", icon: "user", keywords: "log out logout" },

  { id: "stop", group: "Rules", title: "Stop alert", text: "Tell me when a token is down this much from what I put in", href: "/wallets", icon: "down", keywords: "loss rule percent" },
  { id: "giveback", group: "Rules", title: "Give-back alert", text: "Tell me when a token falls this far from its best profit", href: "/wallets", icon: "down", keywords: "drawdown rule peak" },
  { id: "target", group: "Rules", title: "Daily profit target", text: "Tell me when today's result reaches this", href: "/wallets", icon: "target", keywords: "goal rule" },
  { id: "loss-limit", group: "Rules", title: "Daily loss limit", text: "Tell me when today's loss reaches this", href: "/wallets", icon: "shield", keywords: "max loss rule" },
  { id: "trim", group: "Rules", title: "Trim plan", text: "Take profit in steps, at gains you choose", href: "/wallets", icon: "scissors", keywords: "take profit sell levels rule" },

  { id: "merrymen", group: "Connections", title: "Merrymen", text: "Auto mode: an agent trades for you inside limits you sign (coming soon)", href: "/connections", icon: "plug", keywords: "agent auto trading" },
  { id: "claude", group: "Connections", title: "Claude", text: "Ask Claude about your wallets and alerts (coming soon)", href: "/connections", icon: "plug", keywords: "ai agent anthropic" },
  { id: "grokbot", group: "Connections", title: "Grokbot", text: "A Grok bot that reads your positions and rules (coming soon)", href: "/connections", icon: "plug", keywords: "ai agent grok xai" },
  { id: "hermes", group: "Connections", title: "Hermes", text: "Use a Hermes model for your CoTrader's chat, through OpenRouter", href: "/agents?setup=chat", icon: "plug", keywords: "ai agent nous openrouter" },
  { id: "own-agent", group: "Connections", title: "Your own agent", text: "Connect any agentic setup over an API (coming soon)", href: "/connections", icon: "plug", keywords: "custom ai agent" },
  { id: "api-keys", group: "Connections", title: "Personal API keys", text: "Let your own scripts read your wallets and alerts (coming soon)", href: "/connections", icon: "key", keywords: "developer token" },
  { id: "webhooks", group: "Connections", title: "Webhooks", text: "Send an alert to a URL of yours (coming soon)", href: "/connections", icon: "webhook", keywords: "developer http callback" },

  { id: "docs", group: "Docs", title: "Read the docs", text: "Everything about Stryke and its CoTraders", href: DOCS, external: true, icon: "book", keywords: "documentation help guide" },
  { id: "docs-safety", group: "Docs", title: "Is this safe?", text: "What the CoTrader can and cannot do, and what it keeps", href: DOC_PAGES.safety, external: true, icon: "shield", keywords: "safety privacy security scam trust custody keys private" },
  { id: "docs-watching", group: "Docs", title: "How watching works", text: "Wallets, positions, rules and alerts", href: DOC_PAGES.watching, external: true, icon: "book", keywords: "docs wallet alerts rules" },
  { id: "docs-scorecard", group: "Docs", title: "How the call scorecard works", text: "What happens to the chat you upload", href: DOC_PAGES.scorecard, external: true, icon: "book", keywords: "docs telegram privacy" },
  { id: "docs-tokens", group: "Docs", title: "Tokens: search and pages", text: "Where token data comes from", href: DOC_PAGES.tokens, external: true, icon: "book", keywords: "docs price chart" },
];

const norm = (s: string) => s.toLowerCase().replace(/[^\p{L}\p{N}₦$€£¥₹ ]/gu, " ").replace(/\s+/g, " ").trim();

/** 0 title starts with the words, 1 a word of the title starts with them, 2 the title contains them, 3 the line or keywords do, 9 no match. */
function score(e: { title: string; text?: string; keywords?: string }, words: string[]): number {
  const title = norm(e.title);
  const rest = norm(`${e.text ?? ""} ${e.keywords ?? ""}`);
  const full = words.join(" ");
  // Every word has to be found somewhere, so "dark mode" does not match everything with "mode" in it only.
  if (!words.every((w) => title.includes(w) || rest.includes(w))) return 9;
  if (title.startsWith(full)) return 0;
  if (words.every((w) => title.split(" ").some((t) => t.startsWith(w)))) return 1;
  if (words.every((w) => title.includes(w))) return 2;
  return 3;
}

/** The entries that match what was typed, best first. With nothing typed, all of them in their own order. */
export function searchEntries<T extends { title: string; text?: string; keywords?: string }>(query: string, entries: T[]): T[] {
  const words = norm(query).split(" ").filter(Boolean);
  if (words.length === 0) return entries;
  return entries
    .map((e, i) => ({ e, i, s: score(e, words) }))
    .filter((x) => x.s < 9)
    .sort((a, b) => a.s - b.s || a.i - b.i)
    .map((x) => x.e);
}
