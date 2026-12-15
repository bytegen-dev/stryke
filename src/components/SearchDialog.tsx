"use client";

import { useScrollLock } from "@/components/useScrollLock";
import { ArrowDownRight, BellRing, BookOpen, NotebookPen, Gauge, Coins, Eye, EyeOff, KeyRound, LayoutDashboard, type LucideIcon, Palette, Plug, Scissors, ScanSearch, Search, Settings, ShieldAlert, Target, UserRound, Wallet, Webhook, CircleHelp, TrendingDown, ArrowLeftRight, FlaskConical, Bot, MessagesSquare } from "lucide-react";
import { Dialog as DialogPrimitive } from "radix-ui";
import { useRouter } from "next/navigation";
import { useTranslations } from "next-intl";
import { useEffect, useMemo, useRef, useState } from "react";
import { AGENT_EVENT, useChatLog } from "@/components/AgentChat";
import { ChainIcon } from "@/components/kit/ChainIcon";
import { Kbd, Pill } from "@/components/kit/kit";
import { TokenLogo } from "@/components/TokenLogo";
import { SafetyWord, useSafetyMap } from "@/components/safety/Safety";
import { useDemoBriefs } from "@/components/paper/useDemoBriefs";
import { Skeleton } from "@/components/ui/skeleton";
import { useWatchData } from "@/components/useWatchData";
import type { Agent } from "@/lib/agent/profile.ts";
import { parseMarkdown, plainText } from "@/lib/agent/markdown.ts";
import { shortMint } from "@/lib/format.ts";
import { ENTRIES, searchEntries, type Entry, type Group } from "@/lib/searchIndex.ts";
import { fmtCompactUsd, fmtPrice } from "@/lib/tokens/format.ts";
import { isEvm, isMint, type TokenHit } from "@/lib/tokens/search.ts";
import { cn } from "@/lib/utils";

const ICONS: Record<string, LucideIcon> = {
  overview: LayoutDashboard, swap: ArrowLeftRight, flask: FlaskConical, watch: Eye, alerts: BellRing, journal: NotebookPen, gauge: Gauge, scan: ScanSearch, plug: Plug, user: UserRound, settings: Settings, palette: Palette, coins: Coins, eyeoff: EyeOff, bell: BellRing,
  wallet: Wallet, bot: Bot, chat: MessagesSquare, help: CircleHelp, down: ArrowDownRight, target: Target, shield: ShieldAlert, scissors: Scissors, key: KeyRound, webhook: Webhook, book: BookOpen, trend: TrendingDown,
};

/** One thing the search can open: an entry of the app, something of the person's, or a token. */
interface Row {
  key: string;
  group: string;
  title: string;
  text?: string;
  keywords?: string;
  icon?: string;
  href?: string;
  external?: boolean;
  action?: "welcome" | "agent";
  /** For a CoTrader or one of its messages: whose chat opens. */
  agentId?: string;
  token?: TokenHit;
}

/** The order the groups appear in. The person's own things come first, then the app's own entries; tokens found on the markets come last, since they are the most likely to be noise. */
const ORDER = ["CoTraders", "Messages", "Your tokens", "Your wallets", "Go to", "Do", "Settings", "Rules", "Connections", "Docs", "Alerts", "Tokens"];
/** With nothing typed, only these are shown: the rest would be a wall. */
const BROWSE: Group[] = ["Go to", "Do", "Docs"];
/** Each group's name in the messages (the English names above stay as the keys the rows are sorted by). */
const GROUP_KEY: Record<string, string> = { CoTraders: "cotraders", Messages: "messages", "Your tokens": "yourTokens", "Your wallets": "yourWallets", "Go to": "goTo", Do: "do", Settings: "settings", Rules: "rules", Connections: "connections", Docs: "docs", Alerts: "alerts", Tokens: "tokens" };

/**
 * The search window, opened with Cmd+K (Ctrl+K) or the Search button, in the way of the docs' search: a box at the top, the results under it, arrow keys and Enter to
 * choose, Escape to close. It finds any screen, setting, action, rule or doc, your own wallets, tokens and alerts, and any Solana token by name or address.
 */
export function SearchDialog({ open, onOpenChange, initialQuery = "" }: { open: boolean; onOpenChange: (open: boolean) => void; /** What the box starts with each time it opens (a link to /search?q=bonk). */ initialQuery?: string }) {
  const t = useTranslations("search");
  useScrollLock(open);
  const ti = useTranslations("searchIndex");
  const ta = useTranslations("agents");
  const router = useRouter();
  const { data } = useWatchData(open);
  const input = useRef<HTMLInputElement>(null);
  const [q, setQ] = useState("");
  const [active, setActive] = useState(0);
  const log = useChatLog();
  const [agents, setAgents] = useState<Agent[]>([]);
  const [tokens, setTokens] = useState<{ q: string; hits: TokenHit[]; failed: boolean } | null>(null);

  // Each time it opens, the box starts with what the link gave it (usually nothing).
  useEffect(() => {
    if (!open) return;
    const id = setTimeout(() => setQ(initialQuery), 0);
    return () => clearTimeout(id);
  }, [open, initialQuery]);

  // The person's CoTraders, read each time the window opens.
  useEffect(() => {
    if (!open) return;
    let alive = true;
    fetch("/api/agent", { cache: "no-store" })
      .then((r) => (r.ok ? r.json() : null))
      .then((j: { agents?: Agent[] } | null) => alive && setAgents(j?.agents ?? []))
      .catch(() => undefined);
    return () => {
      alive = false;
    };
  }, [open]);

  const text = q.trim();
  // Tokens: asked for when two or more characters are typed, once typing pauses.
  useEffect(() => {
    if (text.length < 2) return;
    let alive = true;
    const id = setTimeout(async () => {
      try {
        const res = await fetch(`/api/tokens/search?q=${encodeURIComponent(text)}&chain=all`);
        const j = (await res.json().catch(() => null)) as { hits?: TokenHit[] } | null;
        if (alive) setTokens({ q: text, hits: res.ok ? (j?.hits ?? []) : [], failed: !res.ok });
      } catch {
        if (alive) setTokens({ q: text, hits: [], failed: true });
      }
    }, 280);
    return () => {
      alive = false;
      clearTimeout(id);
    };
  }, [text]);

  // A found token's own metadata backs up the picture the market data has, or fills it in when that has none.
  const briefs = useDemoBriefs(useMemo(() => tokens?.hits ?? [], [tokens]));

  const safety = useSafetyMap((tokens?.hits ?? []).map((h) => ({ mint: h.mint, chain: h.chain })));
  const rows = useMemo<Row[]>(() => {
    const app: Row[] = (text ? ENTRIES : ENTRIES.filter((e) => BROWSE.includes(e.group))).map((e: Entry) => ({ key: e.id, group: e.group, title: ti(`${e.id}.title`), text: ti(`${e.id}.text`), keywords: `${e.keywords ?? ""} ${e.title} ${e.text}`, icon: e.icon, href: e.href, external: e.external, action: e.action }));
    const mine: Row[] = [];
    if (text) {
      for (const w of data?.watches ?? []) {
        mine.push({ key: `w:${w.wallet}`, group: "Your wallets", title: w.name || shortMint(w.wallet), text: `${w.name ? `${shortMint(w.wallet)} · ` : ""}${t("watched", { count: w.view.length })}`, keywords: `${w.wallet} ${w.name}`, icon: "wallet", href: "/wallets" });
        for (const p of w.view) mine.push({ key: `c:${p.mint}`, group: "Your tokens", title: shortMint(p.mint), text: p.free ? t("youHoldFree") : t("youHold"), keywords: p.mint, icon: "coins", href: `/token/${p.mint}` });
      }
      for (const a of agents) {
        const tone = ta(`tone.${a.tone}`);
        mine.push({ key: `g:${a.id}`, group: "CoTraders", title: a.name, text: a.isDefault ? (a.asleep ? t("agentDefaultAsleep", { tone }) : t("agentDefault", { tone })) : a.asleep ? t("agentAsleep", { tone }) : tone, keywords: a.personality, icon: "bot", action: "agent", agentId: a.id });
      }
      for (const c of log) {
        c.turns.forEach((turn, i) => {
          if (turn.failed || !turn.content.trim()) return;
          const line = (turn.role === "assistant" ? plainText(parseMarkdown(turn.content)) : turn.content).replace(/\s+/g, " ").trim();
          mine.push({ key: `m:${c.agentId}:${i}`, group: "Messages", title: line.length > 90 ? `${line.slice(0, 90)}…` : line, text: turn.role === "user" ? t("youTo", { name: c.name }) : t("from", { name: c.name }), keywords: line, icon: "chat", action: "agent", agentId: c.agentId });
        });
      }
      for (const a of data?.alerts ?? []) mine.push({ key: `a:${a.id}`, group: "Alerts", title: a.title, text: a.body, icon: "alerts", href: "/alerts" });
    }
    const matched = [...searchEntries(text, [...mine, ...app])];
    // A pasted address opens that token straight away, whether or not a search finds it.
    const direct: Row[] = isMint(text) && !isEvm(text) ? [{ key: `open:${text}`, group: "Tokens", title: t("openMint", { mint: shortMint(text) }), text: t("openPage"), icon: "coins", href: `/token/${text}` }] : [];
    const fromServer: Row[] = tokens && tokens.q === text ? tokens.hits.map((h) => ({ key: `t:${h.chain}:${h.mint}`, group: "Tokens", title: h.name, text: `${h.symbol} · ${shortMint(h.mint)}`, href: h.chain === "solana" ? `/token/${h.mint}` : `/token/${h.mint}?chain=${h.chain}`, token: h })) : [];
    const seen = new Set<string>();
    const all = [...direct, ...fromServer, ...matched].filter((r) => (seen.has(r.key) ? false : (seen.add(r.key), true)));
    return ORDER.flatMap((g) => all.filter((r) => r.group === g));
  }, [text, data, tokens, agents, log, t, ti, ta]);

  const at = Math.min(active, Math.max(0, rows.length - 1));
  const searching = text.length >= 2 && (!tokens || tokens.q !== text);

  function choose(r: Row) {
    onOpenChange(false);
    if (r.action === "welcome") window.dispatchEvent(new Event("replay:welcome"));
    if (r.action === "agent") window.dispatchEvent(new CustomEvent(AGENT_EVENT, { detail: { id: r.agentId } }));
    else if (r.external && r.href) window.open(r.href, "_blank", "noopener,noreferrer");
    else if (r.href) router.push(r.href);
  }

  function type(v: string) {
    setQ(v);
    setActive(0);
  }

  const groups = ORDER.map((g) => ({ g, items: rows.filter((r) => r.group === g) })).filter((x) => x.items.length > 0);

  return (
    <DialogPrimitive.Root
      open={open}
      onOpenChange={(o) => {
        if (!o) setQ(""); // the next time it opens, the box is empty
        onOpenChange(o);
      }}
    >
      <DialogPrimitive.Portal>
        <DialogPrimitive.Overlay className="fixed inset-0 z-[80] bg-background/80 backdrop-blur-sm data-[state=open]:animate-in data-[state=open]:fade-in-0 data-[state=closed]:animate-out data-[state=closed]:fade-out-0" />
        {/* The box draws its own cut corners and edge, so nothing on it may scroll or clip: the list scrolls inside, clipped to the same corners. */}
        <DialogPrimitive.Content
          aria-describedby={undefined}
          className="cut-dialog fixed top-[calc(8dvh+env(safe-area-inset-top))] left-1/2 z-[81] flex max-h-[min(36rem,calc(100dvh-1rem-env(safe-area-inset-top)))] w-[min(40rem,calc(100vw-1.5rem))] -translate-x-1/2 flex-col border border-border bg-card p-0 outline-none data-[state=open]:animate-in data-[state=open]:fade-in-0 data-[state=open]:zoom-in-95 data-[state=open]:duration-200 data-[state=closed]:animate-out data-[state=closed]:fade-out-0 data-[state=closed]:zoom-out-95 data-[state=closed]:duration-150"
        >
          <DialogPrimitive.Title className="sr-only">{t("title")}</DialogPrimitive.Title>
          <div className="flex min-h-0 flex-1 flex-col overflow-hidden [clip-path:polygon(var(--cut)_0,100%_0,100%_calc(100%-var(--cut)),calc(100%-var(--cut))_100%,0_100%,0_var(--cut))]">
            <div className="flex h-14 shrink-0 items-center gap-3 border-b border-border px-4">
              <Search className="size-5 shrink-0 text-muted-foreground" aria-hidden />
              <input
                ref={input}
                value={q}
                onChange={(e) => type(e.target.value)}
                onKeyDown={(e) => {
                  if (e.key === "ArrowDown") {
                    e.preventDefault();
                    setActive(Math.min(at + 1, rows.length - 1));
                  } else if (e.key === "ArrowUp") {
                    e.preventDefault();
                    setActive(Math.max(at - 1, 0));
                  } else if (e.key === "Enter" && rows[at]) {
                    e.preventDefault();
                    choose(rows[at]);
                  }
                }}
                placeholder={t("placeholder")}
                aria-label={t("title")}
                role="combobox"
                aria-expanded
                aria-controls="search-results"
                autoComplete="off"
                spellCheck={false}
                autoFocus
                className="h-full min-w-0 flex-1 bg-transparent text-base outline-none placeholder:text-muted-foreground"
              />
              <Kbd>Esc</Kbd>
            </div>

            <div id="search-results" role="listbox" className="flex min-h-0 flex-1 flex-col gap-4 overflow-y-auto overscroll-contain p-3 [scrollbar-width:none] [&::-webkit-scrollbar]:hidden">
              {groups.map(({ g, items }) => (
                <section key={g} aria-label={t(`group.${GROUP_KEY[g]}`)} className="flex flex-col">
                  <h2 className="mb-1 px-2 text-xs font-bold text-muted-foreground">{t(`group.${GROUP_KEY[g]}`)}</h2>
                  <ul className="flex flex-col">
                    {items.map((r) => {
                      const i = rows.indexOf(r);
                      const Icon = ICONS[r.icon ?? ""] ?? Search;
                      return (
                        <li key={r.key} role="option" aria-selected={i === at} ref={(el) => void (el && i === at && el.scrollIntoView({ block: "nearest" }))}>
                          <button type="button" onClick={() => choose(r)} onMouseEnter={() => setActive(i)} className={cn("no-press flex w-full items-center gap-3 border-l-2 px-2.5 py-2 text-left transition-colors", i === at ? "border-l-primary bg-primary/10" : "border-l-transparent")}>
                            {r.token ? (
                              <TokenLogo from={[r.token.logo, briefs[r.token.mint]]} mint={r.token.mint} size={32} />
                            ) : (
                              <div className="grid size-8 shrink-0 place-items-center border border-border text-muted-foreground">
                                <Icon className="size-4" strokeWidth={1.75} aria-hidden />
                              </div>
                            )}
                            <div className="flex min-w-0 flex-1 flex-col">
                              <span className="truncate text-sm font-bold">{r.title}</span>
                              {r.text && (
                                <span className="flex items-center gap-1.5 text-xs text-muted-foreground">
                                  {r.token && <ChainIcon chain={r.token.chain} className="size-3.5" />}
                                  <span className="truncate">{r.text}</span>
                                  {r.token && <SafetyWord safety={safety[`${r.token.chain}:${r.token.mint}`]} />}
                                </span>
                              )}
                            </div>
                            {r.token ? (
                              <div className="flex shrink-0 flex-col items-end gap-0.5 text-right">
                                <span className="text-sm font-bold tabular-nums">{fmtPrice(r.token.priceUsd)}</span>
                                <span className="text-xs text-muted-foreground">{r.token.marketCap ? t("marketCap", { amount: fmtCompactUsd(r.token.marketCap) }) : t("liquidity", { amount: fmtCompactUsd(r.token.liquidityUsd) })}</span>
                              </div>
                            ) : r.external ? (
                              <Pill>{t("group.docs")}</Pill>
                            ) : null}
                          </button>
                        </li>
                      );
                    })}
                  </ul>
                </section>
              ))}
              {searching && rows.filter((r) => r.group === "Tokens").length === 0 && (
                <div role="status" aria-busy="true" className="flex flex-col gap-1 px-2.5">
                  <span className="sr-only">{t("searchingTokens")}</span>
                  <Skeleton className="mb-1 h-3 w-14" />
                  {[0, 1].map((i) => (
                    <div key={i} className="flex items-center gap-3 py-2">
                      <Skeleton className="size-8 shrink-0" />
                      <div className="flex flex-1 flex-col gap-2">
                        <Skeleton className="h-4 w-1/3" />
                        <Skeleton className="h-3 w-1/4" />
                      </div>
                      <Skeleton className="h-4 w-14" />
                    </div>
                  ))}
                </div>
              )}
              {!searching && text && rows.length === 0 && (
                <p className="px-2 py-6 text-center text-sm leading-relaxed text-muted-foreground">
                  {tokens?.failed ? t("nothingNoTokens", { text }) : t("nothingTry", { text })}
                </p>
              )}
              {tokens?.failed && tokens.q === text && rows.length > 0 && <p className="px-2 text-xs text-muted-foreground">{t("noTokenSearch")}</p>}
            </div>

            <div className="hidden shrink-0 items-center gap-4 border-t border-border bg-secondary/60 px-4 py-2 text-xs text-muted-foreground sm:flex">
              <span className="flex items-center gap-1.5"><Kbd>↑</Kbd><Kbd>↓</Kbd> {t("toMove")}</span>
              <span className="flex items-center gap-1.5"><Kbd>↵</Kbd> {t("toOpen")}</span>
              <span className="flex items-center gap-1.5"><Kbd>Esc</Kbd> {t("toClose")}</span>
            </div>
          </div>
        </DialogPrimitive.Content>
      </DialogPrimitive.Portal>
    </DialogPrimitive.Root>
  );
}
