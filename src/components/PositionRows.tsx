"use client";

import { GainPill, Pill } from "@/components/kit/kit";
import { WalletAvatar } from "@/components/kit/WalletAvatar";
import { ago } from "@/lib/ago.ts";
import { useMoney } from "@/components/SettingsProvider";
import type { Unit } from "@/lib/cotrader/rules.ts";
import { shortMint } from "@/lib/format.ts";
import type { PositionView } from "@/lib/watch/types.ts";

/** Open positions as rows: a picture of the coin, what it cost and when it opened, what it is worth now and the gain. */
export function PositionRows({ positions, now }: { positions: (PositionView & { unit: Unit })[]; now: number }) {
  const fmt = useMoney();
  return (
    <ul>
      {positions.map((p) => (
        <li key={p.mint} className="grid grid-cols-[auto_1fr_auto] items-center gap-x-4 gap-y-2 border-b border-border/60 py-3.5 last:border-b-0">
          <WalletAvatar address={p.mint} size={36} />
          <div className="flex min-w-0 flex-col gap-0.5">
            <a href={`https://solscan.io/token/${p.mint}`} target="_blank" rel="noreferrer" title={p.mint} className="w-fit font-bold underline-offset-4 hover:text-primary hover:underline">
              {shortMint(p.mint)}
            </a>
            <span className="text-xs text-muted-foreground">
              {p.free ? "Received free" : `Put in ${fmt(p.cost)}`} &middot; opened {ago(p.openedAt, now)}
            </span>
          </div>
          <div className="flex flex-col items-end gap-1">
            <span className="font-bold tabular-nums">{p.value === null ? <span className="text-muted-foreground">No price</span> : fmt(p.value)}</span>
            {p.free ? <Pill>Free</Pill> : p.gainPct !== null && <GainPill pct={p.gainPct} />}
          </div>
        </li>
      ))}
    </ul>
  );
}
