"use client";

import { ArrowUp, BellRing, Eye, Gauge, TrendingDown, TrendingUp, type LucideIcon } from "lucide-react";
import Link from "next/link";
import { useTranslations } from "next-intl";
import { alertAsk } from "@/components/AgentChat";
import { Section } from "@/components/kit/kit";
import { useTokenBriefs } from "@/components/useTokenBriefs";
import { useWatchData } from "@/components/useWatchData";
import { shortMint } from "@/lib/format.ts";
import { nearRules } from "@/lib/watch/overview.ts";
import { cn } from "@/lib/utils";

export interface Omen {
  key: string;
  Icon: LucideIcon;
  bad?: boolean;
  title: string;
  /** What asking about it says. */
  ask: string;
  /** A few characters of it for the circle's band. */
  mark: string;
}

const pct = (n: number) => `${n > 0 ? "+" : n < 0 ? "−" : ""}${Math.abs(n).toFixed(1)}%`;

/** What is stirring in the person's wallets: unread alerts first, then the rules closest to being met, then the biggest movers. Each is a question ready to ask. */
export function useOmens(enabled: boolean): { omens: Omen[]; wallets: number | null } {
  const t = useTranslations("summon");
  const { data } = useWatchData(enabled);
  const watches = data?.watches ?? [];
  const near = nearRules(watches).filter((r) => r.mint && r.progress >= 0.5).slice(0, 2);
  const held = watches.flatMap((w) => w.view).filter((p) => p.value !== null && p.gainPct !== null && p.value > 0).sort((a, b) => b.gainPct! - a.gainPct!);
  const movers = [...new Set([held[0], held.at(-1)])].filter((p) => p !== undefined);
  const briefs = useTokenBriefs([...near.map((r) => r.mint!), ...movers.map((p) => p.mint)]);
  const name = (mint: string) => briefs[mint]?.symbol ?? shortMint(mint);

  const omens: Omen[] = [
    ...(data?.alerts ?? []).filter((a) => !a.read).slice(0, 2).map((a) => ({ key: `alert:${a.id}`, Icon: BellRing, bad: true, title: a.title, ask: alertAsk(a.title, a.body), mark: a.title })),
    ...near.map((r) => {
      const token = name(r.mint!);
      const stop = r.kind === "stop";
      return { key: r.key, Icon: Gauge, bad: stop, title: t(stop ? "nearStop" : "nearTrim", { token, share: Math.round(r.progress * 100) }), ask: t(stop ? "askStop" : "askTrim", { token }), mark: `${token} ${pct(r.at)}` };
    }),
    ...movers.map((p) => {
      const token = name(p.mint);
      const up = p.gainPct! >= 0;
      return { key: `move:${p.mint}`, Icon: up ? TrendingUp : TrendingDown, bad: !up, title: t(up ? "up" : "down", { token, change: pct(p.gainPct!) }), ask: t("askMove", { token }), mark: `${token} ${pct(p.gainPct!)}` };
    }),
  ].slice(0, 4);
  return { omens, wallets: data ? watches.length : null };
}

export function Omens({ omens, wallets, onAsk, className }: { omens: Omen[]; wallets: number | null; onAsk: (text: string) => void; className?: string }) {
  const t = useTranslations("summon");
  return (
    <Section title={t("omens")} info={t("omensInfo")} icon={Eye} className={className}>
      {omens.length > 0 ? (
        <ul className="divide-y divide-border/60">
          {omens.map((o, i) => (
            <li key={o.key} style={{ animationDelay: `${i * 90}ms` }} className="animate-in fade-in-0 slide-in-from-right-3 fill-mode-backwards duration-500 motion-reduce:animate-none">
              <button type="button" onClick={() => onAsk(o.ask)} className="group/omen flex w-full items-center gap-3 px-4 py-3 text-left text-sm transition-colors hover:bg-primary/10">
                <o.Icon className={cn("size-4 shrink-0", o.bad ? "text-destructive" : "text-primary")} aria-hidden />
                <span className="min-w-0 flex-1 text-pretty">{o.title}</span>
                <ArrowUp className="size-4 shrink-0 rotate-45 text-muted-foreground transition-colors group-hover/omen:text-primary" aria-hidden />
              </button>
            </li>
          ))}
        </ul>
      ) : (
        <p className="px-4 py-4 text-sm leading-relaxed text-muted-foreground text-pretty">
          {wallets === 0 ? (
            <Link href="/wallets?add=1" className="font-bold text-primary underline-offset-4 hover:underline">
              {t("addWallet")}
            </Link>
          ) : (
            t("quiet")
          )}
        </p>
      )}
    </Section>
  );
}
