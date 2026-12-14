"use client";

import { ArrowLeftRight, ChevronRight, Percent, RefreshCw, Scale } from "lucide-react";
import Link from "next/link";
import { useTranslations } from "next-intl";
import { useState } from "react";
import { AGENT_EVENT } from "@/components/AgentChat";
import { BotIcon } from "@/components/kit/BotIcon";
import { EmptyState, Section } from "@/components/kit/kit";
import { useJson, type Loaded } from "@/components/research/useJson";
import { ResearchGuide } from "@/components/research/ResearchGuide";
import { useMoney } from "@/components/SettingsProvider";
import { PageHeader } from "@/components/shell/PageHeader";
import { RowsSkeleton } from "@/components/skeletons";
import { TokenLogo } from "@/components/TokenLogo";
import { useTokenBriefs } from "@/components/useTokenBriefs";
import { shortMint } from "@/lib/format.ts";
import type { PerpMarket } from "@/lib/perps/markets.ts";
import type { ExecutionReport } from "@/lib/research/execution.ts";
import { compareFunding } from "@/lib/research/funding.ts";
import type { TokenizedQuote } from "@/lib/research/premium.ts";
import { cn } from "@/lib/utils";

/** A funding gap on a market this small or smaller is too thin to act on. */
const MIN_OI_USD = 500_000;
/** A stock token this close to the stock's price is said to match it. */
const SAME_PCT = 0.5;

/** Three questions a trader has, each answered when the page opens, with something to press on every line. */
export function ResearchScreen() {
  const nav = useTranslations("nav");
  const pages = useTranslations("pages");
  const [guiding, setGuiding] = useState(false);
  return (
    <div className="flex flex-col gap-8">
      <ResearchGuide open={guiding} setOpen={setGuiding} />
      <PageHeader title={nav("research")} guide={() => setGuiding(true)}>{pages("researchIntro")}</PageHeader>
      <div className="stagger-in flex flex-col gap-6">
        <Swaps />
        <Funding />
        <Stocks />
      </div>
    </div>
  );
}

/** What a failed request says: the server's own sentence when it sent one. */
function Failed({ result, retry }: { result: Extract<Loaded<unknown>, { state: "error" }>; retry: () => void }) {
  const t = useTranslations("research");
  return (
    <EmptyState icon={RefreshCw} title={t("failedTitle")} action={<button type="button" onClick={retry} className="h-11 px-1 text-sm font-bold underline underline-offset-4 hover:text-primary">{t("tryAgain")}</button>}>
      {result.message || t("failedBody")}
    </EmptyState>
  );
}

const Loading = () => <RowsSkeleton rows={3} className="px-4" />;
const Answer = ({ children }: { children: React.ReactNode }) => <p className="border-b border-border px-4 py-3 text-sm leading-relaxed text-pretty">{children}</p>;
const Note = ({ children }: { children: React.ReactNode }) => <p className="px-4 py-3 text-xs leading-relaxed text-muted-foreground text-pretty">{children}</p>;

/** One line of an answer: the whole line is the link, and the word at its end says where it goes. */
function Row({ href, picture, title, detail, value, tone, go }: { href: string; picture?: React.ReactNode; title: string; detail: string; value?: string; tone?: "good" | "bad"; go: string }) {
  return (
    <li>
      <Link href={href} className="group flex items-center gap-3 border-b border-border/60 px-4 py-3 transition-colors hover:bg-primary/10 focus-visible:bg-primary/10 focus-visible:outline-none">
        {picture}
        <span className="flex min-w-0 flex-1 flex-col">
          <span className="truncate text-sm font-bold">{title}</span>
          <span className="text-xs text-muted-foreground text-pretty">{detail}</span>
        </span>
        {value && <span className={cn("shrink-0 text-sm font-bold tabular-nums", tone === "good" && "text-primary", tone === "bad" && "text-destructive")}>{value}</span>}
        <span className="inline-flex shrink-0 items-center gap-1 text-xs font-bold text-muted-foreground group-hover:text-primary">
          <span className="hidden sm:inline">{go}</span>
          <ChevronRight className="size-4" aria-hidden />
        </span>
      </Link>
    </li>
  );
}

type ExecData = { swaps: number; report: ExecutionReport };

function Swaps() {
  const t = useTranslations("research");
  const money = useMoney();
  const [load, reload] = useJson<ExecData>("/api/research/execution");
  const rows = load.state === "ready" ? load.data.report.rows : [];
  const worst = [...rows].filter((r) => r.costSol > 0).sort((a, b) => b.costSol - a.costSol).slice(0, 3);
  const briefs = useTokenBriefs(worst.map((r) => r.mint));
  const total = load.state === "ready" ? load.data.report.totals.costSol : 0;
  const addWallet = <Link href="/wallets" className="inline-flex h-11 items-center px-1 text-sm font-bold underline underline-offset-4 hover:text-primary">{t("addWallet")}</Link>;
  return (
    <Section title={t("swapsQ")} icon={ArrowLeftRight} info={t("swapsInfo")}>
      {load.state === "loading" ? <Loading /> : load.state === "error" ? (
        load.status === 401 || load.status === 404 ? <EmptyState icon={ArrowLeftRight} title={t("noWallet")} action={addWallet}>{t("noWalletBody")}</EmptyState> : <Failed result={load} retry={reload} />
      ) : rows.length === 0 ? (
        <Note>{t("swapsNone")}</Note>
      ) : (
        <>
          <Answer>{t(total > 0 ? "swapsCost" : "swapsBeat", { count: rows.length, amount: money(Math.abs(total), "SOL") })}</Answer>
          {worst.length > 0 && (
            <ul>
              {worst.map((r) => (
                <Row key={r.signature} href={`/token/${r.mint}`} picture={<TokenLogo from={[briefs[r.mint]]} mint={r.mint} size={28} />}
                  title={briefs[r.mint]?.symbol || shortMint(r.mint)} detail={t(r.side === "buy" ? "boughtAbove" : "soldBelow", { pct: Math.abs(r.costPct).toFixed(2) })}
                  value={money(r.costSol, "SOL")} tone="bad" go={t("seeCoin")} />
              ))}
            </ul>
          )}
          <div className="px-4 py-3">
            <button type="button" onClick={() => window.dispatchEvent(new CustomEvent(AGENT_EVENT, { detail: { ask: t("swapsAsk") } }))} className="bot-hover inline-flex items-center gap-1.5 text-sm font-bold underline-offset-4 hover:text-primary hover:underline">
              <BotIcon className="size-4 shrink-0" /> {t("askWhy")}
            </button>
          </div>
        </>
      )}
    </Section>
  );
}

type VenuesData = { venues: { hyperliquid: PerpMarket[]; jupiter: PerpMarket[]; phoenix: PerpMarket[] } };

function Funding() {
  const t = useTranslations("research");
  const [load, reload] = useJson<VenuesData>("/api/perps/markets?venue=all");
  const rows = load.state === "ready" ? compareFunding(load.data.venues, MIN_OI_USD).filter((r) => r.spreadPts !== null).slice(0, 5) : [];
  return (
    <Section title={t("fundingQ")} icon={Percent} info={t("fundingInfo")}>
      {load.state === "loading" ? <Loading /> : load.state === "error" ? <Failed result={load} retry={reload} /> : rows.length === 0 ? (
        <Note>{t("fundingNone")}</Note>
      ) : (
        <>
          <ul>
            {rows.map((r) => {
              const venue = (name: string | null) => t(`venue_${r.quotes.find((q) => q.name === name)?.venue ?? "hyperliquid"}`);
              return <Row key={r.symbol} href={`/perps?market=${encodeURIComponent(r.longOn ?? r.symbol)}`} title={r.symbol} detail={t("fundingPair", { long: venue(r.longOn), short: venue(r.shortOn) })} value={t("aYear", { pct: (r.spreadPts ?? 0).toFixed(0) })} tone="good" go={t("openPerps")} />;
            })}
          </ul>
          <Note>{t("fundingWarn")}</Note>
        </>
      )}
    </Section>
  );
}

type PremiumData = { marketOpen: boolean; rows: { ticker: string; referencePx: number; token: TokenizedQuote | null; premiumPct: number | null }[] };

function Stocks() {
  const t = useTranslations("research");
  const [load, reload] = useJson<PremiumData>("/api/research/premium");
  const rows = load.state === "ready" ? load.data.rows.flatMap((r) => (r.token && r.premiumPct !== null ? [{ ticker: r.ticker, token: r.token, gap: r.premiumPct }] : [])) : [];
  const briefs = useTokenBriefs(rows.map((r) => r.token.mint));
  return (
    <Section title={t("stocksQ")} icon={Scale} info={t("stocksInfo")}>
      {load.state === "loading" ? <Loading /> : load.state === "error" ? <Failed result={load} retry={reload} /> : rows.length === 0 ? (
        <Note>{t("stocksNone")}</Note>
      ) : (
        <>
          <ul>
            {rows.map((r) => {
              const same = Math.abs(r.gap) < SAME_PCT;
              return <Row key={r.ticker} href={`/token/${r.token.mint}`} picture={<TokenLogo from={[briefs[r.token.mint]]} mint={r.token.mint} size={28} />} title={r.ticker}
                detail={same ? t("stockSame") : t(r.gap > 0 ? "stockDearer" : "stockCheaper", { pct: Math.abs(r.gap).toFixed(1) })}
                tone={same ? undefined : r.gap > 0 ? "bad" : "good"} value={same ? "≈" : `${r.gap > 0 ? "+" : ""}${r.gap.toFixed(1)}%`} go={t("seeCoin")} />;
            })}
          </ul>
          {load.state === "ready" && !load.data.marketOpen && <Note>{t("marketClosed")}</Note>}
        </>
      )}
    </Section>
  );
}
