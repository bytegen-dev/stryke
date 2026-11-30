"use client";

import Link from "next/link";
import { GainPill, Pill } from "@/components/kit/kit";
import { TokenLogo } from "@/components/TokenLogo";
import { useTokenBriefs } from "@/components/useTokenBriefs";
import { ago } from "@/lib/ago.ts";
import { useMoney } from "@/components/SettingsProvider";
import type { Unit } from "@/lib/cotrader/rules.ts";
import { shortMint } from "@/lib/format.ts";
import type { PositionView } from "@/lib/watch/types.ts";

/** Open positions as rows: the token's picture, ticker and name (its shortened address while those are not known), what it cost and when it opened, what it is worth now and the gain. */
export function PositionRows({
  positions,
  now,
}: {
  positions: (PositionView & { unit: Unit })[];
  now: number;
}) {
  const fmt = useMoney();
  const briefs = useTokenBriefs(positions.map((p) => p.mint));
  return (
    <ul>
      {positions.map((p) => {
        const brief = briefs[p.mint];
        return (
          <li
            key={p.mint}
            className="grid grid-cols-[auto_1fr_auto] items-center gap-x-4 gap-y-2 border-b border-border/60 py-3.5 last:border-b-0"
          >
            <TokenLogo logo={brief?.logo ?? null} alt={brief?.altLogos} mint={p.mint} size={36} />
            <div className="flex min-w-0 flex-col gap-0.5">
              <Link
                href={`/token/${p.mint}`}
                title={p.mint}
                className="w-fit font-bold underline-offset-4 hover:text-primary hover:underline"
              >
                {brief?.symbol || shortMint(p.mint)}
              </Link>
              <span className="truncate text-xs text-muted-foreground">
                {brief?.name && <>{brief.name} &middot; </>}
                {p.free ? "Received free" : `Put in ${fmt(p.cost, p.unit)}`} &middot;
                opened {ago(p.openedAt, now)}
              </span>
            </div>
            <div className="flex flex-col items-end gap-1">
              <span className="font-bold tabular-nums">
                {p.value === null ? (
                  <span className="text-muted-foreground">Dead</span>
                ) : (
                  fmt(p.value, p.unit)
                )}
              </span>
              {p.free ? (
                <Pill>Free</Pill>
              ) : (
                p.gainPct !== null && <GainPill pct={p.gainPct} />
              )}
            </div>
          </li>
        );
      })}
    </ul>
  );
}
