"use client";

import { useTranslations } from "next-intl";
import Link from "next/link";
import { GainPill, Pill } from "@/components/kit/kit";
import { TokenLogo } from "@/components/TokenLogo";
import { useTokenBriefs } from "@/components/useTokenBriefs";
import type { TokenBrief } from "@/lib/tokens/batch.ts";
import { useAgo } from "@/components/useAgo";
import { useMoney } from "@/components/SettingsProvider";
import type { Unit } from "@/lib/cotrader/rules.ts";
import { shortMint } from "@/lib/format.ts";
import type { PositionView } from "@/lib/watch/types.ts";
import { cn } from "@/lib/utils";

/** Open positions as rows: the token's picture, ticker and name (its shortened address while those are not known), what it cost and when it opened, what it is worth now and the gain. */
export function PositionRows<P extends PositionView & { unit: Unit }>({
  positions,
  now,
  hrefFor = (mint) => `/token/${mint}`,
  actions,
  briefs: given,
}: {
  /** The tokens' names and pictures when they were read elsewhere (tokens on other chains than Solana, which are not read here). */
  briefs?: Record<string, TokenBrief>;
  positions: P[];
  now: number;
  /** Where a row's name goes: the token's page, or its paper trading page. */
  hrefFor?: (mint: string) => string;
  /** Something after each row (a menu of what can be done with it). */
  actions?: (p: P) => React.ReactNode;
}) {
  const tt = useTranslations("trades");
  const t = useTranslations("position");
  const ago = useAgo();
  const fmt = useMoney();
  const own = useTokenBriefs(positions.map((p) => p.mint));
  const briefs = given ? { ...own, ...given } : own;
  return (
    <ul>
      {positions.map((p) => {
        const brief = briefs[p.mint];
        return (
          <li
            key={p.mint}
            className={cn("grid items-center gap-x-4 gap-y-2 border-b border-border/60 py-3.5 last:border-b-0", actions ? "grid-cols-[auto_1fr_auto_auto]" : "grid-cols-[auto_1fr_auto]")}
          >
            <TokenLogo from={[brief]} mint={p.mint} size={36} />
            <div className="flex min-w-0 flex-col gap-0.5">
              <Link
                href={hrefFor(p.mint)}
                title={p.mint}
                className="w-fit font-bold underline-offset-4 hover:text-primary hover:underline"
              >
                {brief?.symbol || shortMint(p.mint)}
              </Link>
              <span className="truncate text-xs text-muted-foreground">
                {brief?.name && <>{brief.name} &middot; </>}
                {p.free ? tt("receivedFree") : t("putIn", { amount: fmt(p.cost, p.unit) })} &middot;{" "}
                {tt("openedWhen", { when: ago(p.openedAt, now) })}
              </span>
            </div>
            <div className="flex flex-col items-end gap-1">
              <span className="font-bold tabular-nums">
                {p.value === null ? (
                  <span className="text-muted-foreground">{tt("deadTag")}</span>
                ) : (
                  fmt(p.value, p.unit)
                )}
              </span>
              {p.free ? (
                <Pill>{tt("free")}</Pill>
              ) : (
                p.gainPct !== null && <GainPill pct={p.gainPct} />
              )}
            </div>
            {actions?.(p)}
          </li>
        );
      })}
    </ul>
  );
}
