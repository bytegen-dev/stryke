"use client";

import { Flame, RefreshCw, Rocket, Sparkles } from "lucide-react";
import Link from "next/link";
import { useTranslations } from "next-intl";

import { AGENT_EVENT } from "@/components/AgentChat";
import { Segmented } from "@/components/CandleView";
import { EmptyState, Section } from "@/components/kit/kit";
import { Tabs } from "@/components/kit/Tabs";
import { useJson } from "@/components/research/useJson";
import { SafetyBadge } from "@/components/safety/Safety";
import { useMoney } from "@/components/SettingsProvider";
import { TokenLogo } from "@/components/TokenLogo";
import { PageHeader } from "@/components/shell/PageHeader";
import { Skeleton } from "@/components/ui/skeleton";
import { useAgo } from "@/components/useAgo";
import { moverAsk, TIERS, type Mover, type Sort, type Tier } from "@/lib/movers/movers.ts";
import { cn } from "@/lib/utils";
import { useRemembered } from "@/components/useRemembered";

const compact = (n: number) => `$${n >= 1_000_000 ? `${n / 1_000_000}M` : n >= 1000 ? `${Math.round(n / 1000)}k` : n}`;
const Th = ({ children, right }: { children?: React.ReactNode; right?: boolean }) => <th className={cn("whitespace-nowrap px-4 py-2 font-normal", right && "text-right")}>{children}</th>;
const Td = ({ children, right, className }: { children?: React.ReactNode; right?: boolean; className?: string }) => <td className={cn("whitespace-nowrap px-4 py-3 tabular-nums", right && "text-right", className)}>{children}</td>;

/** The table's rows while they are read: each cell the size of what will be in it (the picture with its two lines, then a figure per column). */
function LoadingRows() {
  return Array.from({ length: 8 }, (_, i) => (
    <tr key={i} className="border-b border-border last:border-0" aria-hidden>
      <Td>
        <div className="flex items-center gap-2">
          <Skeleton className="size-7 shrink-0" />
          <div className="flex flex-col"><Skeleton className="my-0.5 h-4 w-16" /><Skeleton className="my-0.5 h-3 w-24" /></div>
        </div>
      </Td>
      {["w-14", "w-14", "w-12", "w-20", "w-14", "w-8"].map((w, c) => (
        <Td key={c} right><Skeleton className={cn("ml-auto h-4", w)} /></Td>
      ))}
    </tr>
  ));
}

/** Small Solana coins being traded now, in three sizes, with the last hour's buys and sells, and a way to ask the CoTrader about one. */
export function MoversScreen() {
  const t = useTranslations("movers");
  const nav = useTranslations("nav");
  const pages = useTranslations("pages");
  const money = useMoney();
  const ago = useAgo();
  const [tier, setTier] = useRemembered<Tier>("movers-tier", "low", Object.keys(TIERS) as Tier[]);
  const [sort, setSort] = useRemembered<Sort>("movers-sort", "hot", ["hot", "new"]);
  const [load, reload] = useJson<{ rows: Mover[]; at: number }>(`/api/movers?tier=${tier}&sort=${sort}`);
  const range = TIERS[tier];
  return (
    <div className="flex flex-col gap-8">
      <PageHeader title={nav("movers")} info={t("range", { min: compact(range.min), max: compact(range.max), liquidity: compact(range.liquidity) })}>{pages("moversIntro")}</PageHeader>
      <div className="flex flex-col gap-4">
        <Tabs<Tier> label={t("tiersLabel")} value={tier} onChange={setTier} tabs={(Object.keys(TIERS) as Tier[]).map((id) => ({ id, label: t(`tier_${id}`) }))} />
        <Section title={t("title")} action={<Segmented<Sort> label={t("sortLabel")} value={sort} onChange={setSort} options={[{ value: "hot", label: t("hot"), Icon: Flame }, { value: "new", label: t("new"), Icon: Sparkles }]} />}>
          {load.state === "error" ? (
            <EmptyState icon={RefreshCw} title={t("failedTitle")} action={<button type="button" onClick={reload} className="h-11 px-1 text-sm font-bold underline underline-offset-4 hover:text-primary">{t("tryAgain")}</button>}>{load.message || t("failedBody")}</EmptyState>
          ) : load.state === "ready" && load.data.rows.length === 0 ? (
            <EmptyState icon={Rocket} title={t("emptyTitle")}>{t("emptyBody")}</EmptyState>
          ) : (
            <div className="overflow-x-auto [scrollbar-width:none] [&::-webkit-scrollbar]:hidden" aria-busy={load.state === "loading"}>
              <table className="w-full min-w-[46rem] text-sm">
                <thead>
                  <tr className="border-b border-border text-left text-xs text-muted-foreground">
                    <Th>{t("coin")}</Th><Th right>{t("value")}</Th><Th right>{t("liquidity")}</Th><Th right>{t("change")}</Th><Th right>{t("buysSells")}</Th><Th right>{t("age")}</Th><Th />
                  </tr>
                </thead>
                <tbody>
                  {load.state === "loading" ? (
                    <LoadingRows />
                  ) : (
                    load.data.rows.map((m) => (
                      <tr key={m.mint} className="border-b border-border last:border-0">
                        <Td>
                          <div className="flex items-center gap-2">
                          <Link href={`/token/${m.mint}`} className="flex items-center gap-2 hover:text-primary">
                            <TokenLogo from={[m.logo]} mint={m.mint} size={28} />
                            <span className="flex flex-col"><span className="flex items-center gap-1.5 font-bold">{m.symbol}</span><span className="max-w-40 truncate text-xs text-muted-foreground">{m.name}</span></span>
                          </Link>
                          <SafetyBadge safety={m.safety} />
                          </div>
                        </Td>
                        <Td right>{money(m.fdvUsd, "USD", true)}</Td>
                        <Td right>{money(m.liquidityUsd, "USD", true)}</Td>
                        <Td right className={m.changePct === null ? "text-muted-foreground" : m.changePct >= 0 ? "text-primary" : "text-destructive"}>{m.changePct === null ? "-" : `${m.changePct > 0 ? "+" : ""}${m.changePct.toFixed(1)}%`}</Td>
                        <Td right><span className="text-primary">{m.buys}</span> / <span className="text-destructive">{m.sells}</span></Td>
                        <Td right className="text-muted-foreground">{m.createdAt ? ago(m.createdAt / 1000, load.data.at / 1000) : "-"}</Td>
                        <Td right>
                          <button type="button" onClick={() => window.dispatchEvent(new CustomEvent(AGENT_EVENT, { detail: { ask: moverAsk(m) } }))} className="text-sm font-bold text-primary underline-offset-4 hover:underline">{t("ask")}</button>
                        </Td>
                      </tr>
                    ))
                  )}
                </tbody>
              </table>
            </div>
          )}
        </Section>
      </div>
    </div>
  );
}
