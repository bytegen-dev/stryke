"use client";

import { ArrowLeftRight, Droplets, Percent, RefreshCw, Scale, Waves } from "lucide-react";
import Link from "next/link";
import { useTranslations } from "next-intl";
import { usePathname, useRouter, useSearchParams } from "next/navigation";
import { useState } from "react";
import { Segmented } from "@/components/CandleView";
import { EmptyState, Pill, Section, StatTile } from "@/components/kit/kit";
import { Tabs } from "@/components/kit/Tabs";
import { WalletAvatar } from "@/components/kit/WalletAvatar";
import { MarkLoader } from "@/components/MarkLoader";
import { useJson, type Loaded } from "@/components/research/useJson";
import { ResearchGuide } from "@/components/research/ResearchGuide";
import { PageHeader } from "@/components/shell/PageHeader";
import { RowsSkeleton, TilesSkeleton } from "@/components/skeletons";
import { useMoney } from "@/components/SettingsProvider";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { useAgo } from "@/components/useAgo";
import { shortMint } from "@/lib/format.ts";
import type { ExecutionReport } from "@/lib/research/execution.ts";
import { diverges, compareFunding, type FundingRow } from "@/lib/research/funding.ts";
import type { PlanResult } from "@/lib/research/lp.ts";
import type { TokenizedQuote } from "@/lib/research/premium.ts";
import type { PerpMarket } from "@/lib/perps/markets.ts";
import { cn } from "@/lib/utils";

type Tab = "execution" | "funding" | "lp" | "premium";
const TABS: Tab[] = ["execution", "funding", "lp", "premium"];

const pct = (n: number, digits = 2) => `${n > 0 ? "+" : ""}${n.toFixed(digits)}%`;
const tone = (n: number) => (n > 0.005 ? "text-primary" : n < -0.005 ? "text-destructive" : "text-muted-foreground");

/** Four tools for traders and liquidity providers: what swaps cost, where funding differs, what a pool would pay, and how tokenized stocks trade against their price. Each shows its assumptions beside the result. */
export function ResearchScreen() {
  const t = useTranslations("research");
  const nav = useTranslations("nav");
  const pages = useTranslations("pages");
  const router = useRouter();
  const path = usePathname();
  const params = useSearchParams();
  const asked = params.get("tab");
  const tab: Tab = TABS.find((x) => x === asked) ?? "execution";
  const [guiding, setGuiding] = useState(false);
  return (
    <div className="flex flex-col gap-8">
      <ResearchGuide open={guiding} setOpen={setGuiding} />
      <PageHeader title={nav("research")} guide={() => setGuiding(true)}>{pages("researchIntro")}</PageHeader>
      <div className="flex flex-col gap-6">
        <Tabs<Tab> label={t("tabsLabel")} value={tab} onChange={(id) => router.replace(id === "execution" ? path : `${path}?tab=${id}`, { scroll: false })} tabs={TABS.map((id) => ({ id, label: t(`tab_${id}`) }))} />
        {tab === "execution" ? <Execution /> : tab === "funding" ? <Funding /> : tab === "lp" ? <Liquidity /> : <Premium />}
      </div>
    </div>
  );
}

/** What a failed request says, in the person's words: the server's own sentence when it sent one. */
function Failed({ result, retry }: { result: Extract<Loaded<unknown>, { state: "error" }>; retry: () => void }) {
  const t = useTranslations("research");
  return (
    <EmptyState icon={RefreshCw} title={t("failedTitle")} action={<button type="button" onClick={retry} className="h-11 px-1 text-sm font-bold underline underline-offset-4 hover:text-primary">{t("tryAgain")}</button>}>
      {result.message || t("failedBody")}
    </EmptyState>
  );
}

/** A table that scrolls inside its box on a narrow screen instead of widening the page. */
const Table = ({ head, children }: { head: React.ReactNode; children: React.ReactNode }) => (
  <div className="overflow-x-auto [scrollbar-width:none] [&::-webkit-scrollbar]:hidden">
    <table className="w-full min-w-[40rem] text-sm">
      <thead>
        <tr className="border-b border-border text-left text-xs text-muted-foreground">{head}</tr>
      </thead>
      <tbody>{children}</tbody>
    </table>
  </div>
);
const Th = ({ children, right }: { children: React.ReactNode; right?: boolean }) => <th className={cn("whitespace-nowrap px-4 py-2 font-normal", right && "text-right")}>{children}</th>;
const Td = ({ children, right, className }: { children: React.ReactNode; right?: boolean; className?: string }) => <td className={cn("whitespace-nowrap px-4 py-3 tabular-nums", right && "text-right", className)}>{children}</td>;
const Assumptions = ({ children }: { children: React.ReactNode }) => <p className="text-pretty text-xs leading-relaxed text-muted-foreground">{children}</p>;

/* ------------------------------------------------------------------------- Execution */

type ExecData = { wallet: string; name: string; swaps: number; notComparable: number; report: ExecutionReport };

function Execution() {
  const t = useTranslations("research");
  const ago = useAgo();
  const [load, reload] = useJson<ExecData>("/api/research/execution");
  const [now] = useState(() => Math.floor(Date.now() / 1000));
  if (load.state === "loading") return <ExecSkeleton />;
  if (load.state === "error") {
    if (load.status === 401) return <EmptyState icon={ArrowLeftRight} title={t("execSignIn")}>{t("execSignInBody")}</EmptyState>;
    if (load.status === 404) return <EmptyState icon={ArrowLeftRight} title={t("execNoWallet")} action={<Link href="/wallets" className="inline-flex h-11 items-center px-1 text-sm font-bold underline underline-offset-4 hover:text-primary">{t("execAddWallet")}</Link>}>{t("execNoWalletBody")}</EmptyState>;
    return <Failed result={load} retry={reload} />;
  }
  const { report, notComparable, swaps, name, wallet } = load.data;
  const { totals, rows, skipped } = report;
  const left = notComparable + skipped.noCandle + skipped.badFill;
  return (
    <div className="flex flex-col gap-6">
      <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
        <StatTile icon={Waves} label={t("execTotal")} value={`${totals.costSol.toFixed(4)} SOL`} tone={totals.costSol > 0.00005 ? "bad" : totals.costSol < -0.00005 ? "good" : undefined} hint={t("execTotalHint", { count: rows.length })} />
        <StatTile icon={Percent} label={t("execPct")} value={totals.costPct === null ? "-" : pct(totals.costPct)} hint={t("execPctHint")} />
        <StatTile icon={Scale} label={t("execOutside")} value={String(totals.outsideRange)} hint={t("execOutsideHint", { cost: totals.outsideRangeCostSol.toFixed(4) })} />
        <StatTile icon={ArrowLeftRight} label={t("execCompared")} value={`${rows.length} / ${swaps}`} hint={left > 0 ? t("execLeft", { count: left }) : undefined} />
      </div>
      <Section title={t("execTitle", { wallet: name || shortMint(wallet) })} icon={Waves} info={t("execInfo")}>
        {rows.length === 0 ? (
          <p className="p-4 text-sm text-muted-foreground">{t("execNone")}</p>
        ) : (
          <Table head={<><Th>{t("colToken")}</Th><Th>{t("colWhen")}</Th><Th right>{t("colFill")}</Th><Th right>{t("colMarket")}</Th><Th right>{t("colCost")}</Th><Th>{t("colRange")}</Th></>}>
            {rows.map((r) => (
              <tr key={r.signature} className="border-b border-border/60 last:border-b-0">
                <Td>
                  <span className="flex items-center gap-2">
                    <WalletAvatar address={r.mint} size={20} />
                    <span>{shortMint(r.mint)}</span>
                    <Pill tone={r.side === "buy" ? "good" : "bad"}>{t(r.side === "buy" ? "buy" : "sell")}</Pill>
                  </span>
                </Td>
                <Td className="text-muted-foreground">{ago(r.time, now)}</Td>
                <Td right>{r.fillPrice.toPrecision(4)}</Td>
                <Td right>{r.marketPrice.toPrecision(4)}</Td>
                <Td right className={tone(-r.costSol)}>{r.costSol.toFixed(5)} SOL <span className="text-xs">({pct(r.costPct)})</span></Td>
                <Td className="text-muted-foreground">{r.insideRange ? t("inside") : t("outside")}</Td>
              </tr>
            ))}
          </Table>
        )}
      </Section>
      <Assumptions>{t("execAssumptions")}</Assumptions>
    </div>
  );
}

function ExecSkeleton() {
  return (
    <div role="status" aria-busy="true" className="flex flex-col gap-6">
      <TilesSkeleton count={4} className="grid gap-4 sm:grid-cols-2 xl:grid-cols-4" />
      <RowsSkeleton rows={6} className="border border-border bg-secondary px-4" />
    </div>
  );
}

/* ------------------------------------------------------------------------- Funding */

type VenuesData = { venues: { hyperliquid: PerpMarket[]; jupiter: PerpMarket[]; phoenix: PerpMarket[] } };
const THRESHOLDS = ["10", "25", "50"] as const;

function Funding() {
  const t = useTranslations("research");
  const money = useMoney();
  const [load, reload] = useJson<VenuesData>("/api/perps/markets?venue=all");
  const [threshold, setThreshold] = useState<(typeof THRESHOLDS)[number]>("25");
  if (load.state === "loading") return <FundingSkeleton />;
  if (load.state === "error") return <Failed result={load} retry={reload} />;
  const rows: FundingRow[] = compareFunding(load.data.venues).slice(0, 30);
  const wide = rows.filter((r) => diverges(r, Number(threshold)));
  return (
    <div className="flex flex-col gap-6">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <p className="text-sm text-muted-foreground">{t("fundingCount", { count: wide.length, pts: threshold })}</p>
        <Segmented label={t("fundingThreshold")} value={threshold} onChange={setThreshold} options={THRESHOLDS.map((v) => ({ value: v, label: t("pts", { n: v }) }))} />
      </div>
      <Section title={t("fundingTitle")} icon={Percent} info={t("fundingInfo")}>
        {rows.length === 0 ? (
          <p className="p-4 text-sm text-muted-foreground">{t("fundingNone")}</p>
        ) : (
          <Table head={<><Th>{t("colCoin")}</Th><Th>{t("colVenue")}</Th><Th right>{t("colFunding")}</Th><Th right>{t("colBasis")}</Th><Th right>{t("colOi")}</Th><Th right>{t("colGap")}</Th></>}>
            {rows.flatMap((r) =>
              r.quotes.map((q, i) => (
                <tr key={`${r.symbol}-${q.venue}`} className={cn("border-b border-border/60", i === r.quotes.length - 1 && "border-border")}>
                  <Td className="font-bold">{i === 0 ? r.symbol : ""}</Td>
                  <Td className="text-muted-foreground">{t(`venue_${q.venue}`)}</Td>
                  <Td right className={tone(-q.fundingApr)}>{pct(q.fundingApr, 1)}</Td>
                  <Td right className={tone(-q.basisPct)}>{pct(q.basisPct, 3)}</Td>
                  <Td right>{money(q.openInterestUsd, "USD")}</Td>
                  <Td right>
                    {i === 0 && r.spreadPts !== null ? (
                      <span className={cn("font-bold", diverges(r, Number(threshold)) && "text-primary")} title={t("fundingPair", { long: r.longOn ?? "", short: r.shortOn ?? "" })}>
                        {r.spreadPts.toFixed(1)} {t("ptsUnit")}
                      </span>
                    ) : i === 0 ? (
                      <span className="text-xs text-muted-foreground">{t("oneVenue")}</span>
                    ) : null}
                  </Td>
                </tr>
              )),
            )}
          </Table>
        )}
      </Section>
      <Assumptions>{t("fundingAssumptions")}</Assumptions>
    </div>
  );
}

function FundingSkeleton() {
  return (
    <div role="status" aria-busy="true" className="flex flex-col gap-6">
      <RowsSkeleton rows={8} className="border border-border bg-secondary px-4" />
    </div>
  );
}

/* ------------------------------------------------------------------------- Liquidity */

type LpData = { pools: PlanResult[]; skipped: number };
const WINDOWS = ["7", "30", "90"] as const;

function Liquidity() {
  const t = useTranslations("research");
  const money = useMoney();
  const [mint, setMint] = useState("");
  const [amount, setAmount] = useState("1000");
  const [days, setDays] = useState<(typeof WINDOWS)[number]>("30");
  const [query, setQuery] = useState<string | null>(null);
  const [load, reload] = useJson<LpData>(query);
  const submit = (e: React.FormEvent) => {
    e.preventDefault();
    const a = Number(amount.replace(",", "."));
    if (!mint.trim() || !(a >= 10)) return;
    setQuery(`/api/research/lp?mint=${encodeURIComponent(mint.trim())}&amount=${a}&days=${days}`);
  };
  const busy = query !== null && load.state === "loading";
  return (
    <div className="flex flex-col gap-6">
      <form onSubmit={submit} className="flex flex-col gap-4">
        <label className="flex flex-col gap-2">
          <span className="text-sm font-bold">{t("lpMint")}</span>
          <div className="flex">
            <div className="cut-bl h-11 min-w-0 flex-1">
              <Input value={mint} onChange={(e) => setMint(e.target.value)} placeholder={t("lpMintPlaceholder")} aria-label={t("lpMint")} className="h-full w-full rounded-none border-0 bg-transparent px-3 text-sm shadow-none focus-visible:ring-0" />
            </div>
            <Button type="submit" disabled={busy || !mint.trim()} className="cut-tr cut-primary h-11 shrink-0 gap-2 rounded-none border-0 px-5 text-sm font-bold text-primary-foreground">
              {busy && <MarkLoader className="size-4" />}
              {t("lpCompare")}
            </Button>
          </div>
        </label>
        <div className="flex flex-wrap items-end gap-4">
          <label className="flex flex-col gap-2">
            <span className="text-sm font-bold">{t("lpAmount")}</span>
            <span className="flex h-11 w-44">
              <Input inputMode="decimal" value={amount} onChange={(e) => setAmount(e.target.value)} aria-label={t("lpAmount")} className="h-full min-w-0 flex-1 rounded-none px-3 text-right text-sm tabular-nums" />
              <span className="grid min-w-14 place-items-center border border-l-0 border-input bg-background/60 px-3 text-xs font-bold text-muted-foreground">USD</span>
            </span>
          </label>
          <Segmented label={t("lpWindow")} value={days} onChange={setDays} options={WINDOWS.map((v) => ({ value: v, label: t("days", { n: v }) }))} />
        </div>
      </form>
      {query === null ? (
        <EmptyState icon={Droplets} title={t("lpEmptyTitle")}>{t("lpEmptyBody")}</EmptyState>
      ) : load.state === "loading" ? (
        <RowsSkeleton rows={4} className="border border-border bg-secondary px-4" />
      ) : load.state === "error" ? (
        <Failed result={load} retry={reload} />
      ) : (
        <div className="flex flex-col gap-4">
          <Section title={t("lpTitle")} icon={Droplets} info={t("lpInfo")}>
            {load.data.pools.length === 0 ? (
              <p className="p-4 text-sm text-muted-foreground">{t("lpNone")}</p>
            ) : (
              <Table head={<><Th>{t("colPool")}</Th><Th right>{t("colFees")}</Th><Th right>{t("colIl")}</Th><Th right>{t("colNet")}</Th><Th right>{t("colApr")}</Th><Th right>{t("colMove")}</Th><Th right>{t("colBreakEven")}</Th></>}>
                {load.data.pools.map((p, i) => (
                  <tr key={p.address} className="border-b border-border/60 last:border-b-0">
                    <Td className="font-bold"><span className="flex items-center gap-2">{p.name}{i === 0 && <Pill tone="good">{t("best")}</Pill>}</span></Td>
                    <Td right className="text-primary">{money(p.feesUsd, "USD")}</Td>
                    <Td right className={tone(p.impermanentLossUsd)}>{money(p.impermanentLossUsd, "USD")}</Td>
                    <Td right className={cn("font-bold", tone(p.netUsd))}>{money(p.netUsd, "USD")}</Td>
                    <Td right>{p.feeAprPct.toFixed(1)}%</Td>
                    <Td right className={tone(p.priceChangePct)}>{pct(p.priceChangePct, 1)}</Td>
                    <Td right className="text-muted-foreground">{p.breakEvenPct ? `${p.breakEvenPct[0].toFixed(0)}% / +${p.breakEvenPct[1].toFixed(0)}%` : "-"}</Td>
                  </tr>
                ))}
              </Table>
            )}
          </Section>
          {load.data.skipped > 0 && <Assumptions>{t("lpSkipped", { count: load.data.skipped })}</Assumptions>}
          <Assumptions>{t("lpAssumptions")}</Assumptions>
        </div>
      )}
    </div>
  );
}

/* ------------------------------------------------------------------------- Tokenized stocks */

type PremiumData = { marketOpen: boolean; rows: { ticker: string; referencePx: number; token: TokenizedQuote | null; premiumPct: number | null }[] };

function Premium() {
  const t = useTranslations("research");
  const money = useMoney();
  const [load, reload] = useJson<PremiumData>("/api/research/premium");
  if (load.state === "loading") return <FundingSkeleton />;
  if (load.state === "error") return <Failed result={load} retry={reload} />;
  const { rows, marketOpen } = load.data;
  return (
    <div className="flex flex-col gap-6">
      {!marketOpen && <p role="status" className="border border-border bg-secondary p-3 text-sm text-muted-foreground">{t("premClosed")}</p>}
      <Section title={t("premTitle")} icon={Scale} info={t("premInfo")}>
        <Table head={<><Th>{t("colStock")}</Th><Th>{t("colToken")}</Th><Th right>{t("colTokenPrice")}</Th><Th right>{t("colReference")}</Th><Th right>{t("colPremium")}</Th><Th right>{t("colLiquidity")}</Th></>}>
          {rows.map((r) => (
            <tr key={r.ticker} className="border-b border-border/60 last:border-b-0">
              <Td className="font-bold">{r.ticker}</Td>
              <Td>{r.token ? <span className="flex items-center gap-2"><WalletAvatar address={r.token.mint} size={20} />{r.token.symbol}<span className="text-xs text-muted-foreground">{shortMint(r.token.mint)}</span></span> : <span className="text-muted-foreground">{t("premNone")}</span>}</Td>
              <Td right>{r.token ? money(r.token.priceUsd, "USD") : "-"}</Td>
              <Td right>{money(r.referencePx, "USD")}</Td>
              <Td right className={cn("font-bold", r.premiumPct === null ? "text-muted-foreground" : Math.abs(r.premiumPct) >= 2 ? "text-destructive" : "")}>{r.premiumPct === null ? "-" : pct(r.premiumPct)}</Td>
              <Td right className="text-muted-foreground">{r.token ? money(r.token.liquidityUsd, "USD") : "-"}</Td>
            </tr>
          ))}
        </Table>
      </Section>
      <Assumptions>{t("premAssumptions")}</Assumptions>
    </div>
  );
}
