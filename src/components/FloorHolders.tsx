"use client";

import { Check, Copy, Users } from "lucide-react";
import { useTranslations } from "next-intl";
import { useState } from "react";
import { GainPill, Pill, Section } from "@/components/kit/kit";
import { WalletAvatar } from "@/components/kit/WalletAvatar";
import { Skeleton } from "@/components/ui/skeleton";
import { useMoney, useFigure } from "@/components/SettingsProvider";
import { useAgo } from "@/components/useAgo";
import { shortMint } from "@/lib/format.ts";
import { fmtCompactUsd, fmtPrice } from "@/lib/tokens/format.ts";
import { cn } from "@/lib/utils";
import { NEAR_PERCENT, type HolderRow } from "@/lib/tokens/floorHolders.ts";

type Load = { state: "idle" } | { state: "loading" } | { state: "error" } | { state: "ok"; holders: HolderRow[]; skipped: number; at: number };

/** One wallet's address, copied on a click. */
function CopyAddress({ address }: { address: string }) {
  const tk = useTranslations("token");
  const [copied, setCopied] = useState(false);
  return (
    <button
      type="button"
      onClick={() => void navigator.clipboard?.writeText(address).then(() => (setCopied(true), setTimeout(() => setCopied(false), 1500)))}
      aria-label={tk("holdersCopy")}
      title={address}
      className="inline-flex items-center gap-1.5 text-sm font-bold transition-colors hover:text-primary"
    >
      {shortMint(address)} {copied ? <Check className="size-3.5 text-primary" aria-hidden /> : <Copy className="size-3.5 text-muted-foreground" aria-hidden />}
    </button>
  );
}

/**
 * The token's biggest holders and what each paid for what it still holds, lowest entry first. Read when asked for: each holder is a few calls on the server, so it is not done for every
 * token page that opens.
 */
export function FloorHolders({ mint }: { mint: string }) {
  const tk = useTranslations("token");
  const ago = useAgo();
  const fmt = useMoney();
  const figure = useFigure();
  const [load, setLoad] = useState<Load>({ state: "idle" });

  const read = () => {
    setLoad({ state: "loading" });
    fetch(`/api/tokens/${mint}/holders`, { cache: "no-store" })
      .then(async (r) => (r.ok ? ((await r.json()) as { holders: HolderRow[]; skipped: number }) : null))
      .then((d) => setLoad(d ? { state: "ok", holders: d.holders, skipped: d.skipped, at: Math.floor(Date.now() / 1000) } : { state: "error" }))
      .catch(() => setLoad({ state: "error" }));
  };

  return (
    <Section title={tk("holdersTitle")} icon={Users}>
      <div className="flex flex-col gap-4 p-4">
        {load.state === "idle" && (
          <div className="flex flex-col items-start gap-3">
            <p className="max-w-prose text-sm text-muted-foreground">{tk("holdersIntro")}</p>
            <button type="button" onClick={read} className="cut-btn cut-btn-solid inline-flex h-11 items-center px-5 text-sm font-bold">
              {tk("holdersRead")}
            </button>
          </div>
        )}

        {load.state === "loading" && (
          <div role="status" aria-label={tk("holdersRead")} className="flex flex-col gap-3">
            {Array.from({ length: 6 }, (_, i) => (
              <div key={i} className="flex items-center gap-3">
                <Skeleton className="size-7 shrink-0" />
                <Skeleton className="h-5 w-28" />
                <Skeleton className="ml-auto h-5 w-20" />
              </div>
            ))}
          </div>
        )}

        {load.state === "error" && (
          <p className="text-sm text-muted-foreground">
            {tk("holdersError")}{" "}
            <button type="button" onClick={read} className="whitespace-nowrap font-bold text-primary underline underline-offset-4">
              {tk("holdersRetry")}
            </button>
          </p>
        )}

        {load.state === "ok" &&
          (load.holders.length === 0 ? (
            <p className="text-sm text-muted-foreground">{tk("holdersEmpty")}</p>
          ) : (
            <>
              <ul className="flex flex-col divide-y divide-border">
                {load.holders.map((h) => {
                  const worth = h.worthUsd === null ? null : figure(h.worthUsd, "USD");
                  return (
                    <li key={h.owner} className="grid grid-cols-[auto_1fr_auto] items-center gap-x-4 gap-y-2 py-3.5 first:pt-0 last:pb-0">
                      <WalletAvatar address={h.owner} size={36} />
                      <div className="flex min-w-0 flex-col gap-0.5">
                        <CopyAddress address={h.owner} />
                        <span className="truncate text-xs text-muted-foreground">
                          {tk("holdersShare", { pct: h.sharePercent })}
                          {h.since !== null && ` · ${tk("holdersHeld", { span: ago.span(h.since, load.at) })}`}
                        </span>
                        {h.entryPriceUsd !== null && (
                          <span className="truncate text-xs text-muted-foreground">{h.entryMarketCapUsd !== null ? tk("holdersEntry", { price: fmtPrice(h.entryPriceUsd), cap: fmtCompactUsd(h.entryMarketCapUsd) }) : tk("holdersEntryOnly", { price: fmtPrice(h.entryPriceUsd) })}</span>
                        )}
                        {h.investedUsd !== null && <span className="truncate text-xs text-muted-foreground">{h.soldUsd ? tk("holdersFlow", { invested: fmt(h.investedUsd, "USD"), sold: fmt(h.soldUsd, "USD") }) : tk("holdersFlowNoSale", { invested: fmt(h.investedUsd, "USD") })}</span>}
                      </div>
                      <div className="flex flex-col items-end gap-1">
                        {worth && (
                          <span className="flex flex-col items-end leading-tight">
                            <span className="font-bold tabular-nums">{worth.main}</span>
                            {worth.sub && <span className="text-xs text-muted-foreground tabular-nums">{worth.sub}</span>}
                          </span>
                        )}
                        <div className="flex flex-wrap items-center justify-end gap-1.5">
                          {h.insider && <Pill tone="bad">{tk("holdersInsider")}</Pill>}
                          {h.entry === "bought" && h.gainPercent !== null && Math.abs(h.gainPercent) <= NEAR_PERCENT && <Pill>{tk("holdersNear")}</Pill>}
                          {h.entry === "bought" ? (
                            <>
                              {h.profitUsd !== null && <span className={cn("text-sm font-bold tabular-nums", h.profitUsd >= 0 ? "text-primary" : "text-destructive")}>{h.profitUsd > 0 ? "+" : ""}{fmt(h.profitUsd, "USD")}</span>}
                              <GainPill pct={h.profitPercent} />
                            </>
                          ) : (
                            <Pill>{h.entry === "received" ? tk("holdersReceived") : tk("holdersUnknown")}</Pill>
                          )}
                        </div>
                      </div>
                    </li>
                  );
                })}
              </ul>
              <p className="text-xs text-muted-foreground">{tk("holdersNote")}</p>
            </>
          ))}
      </div>
    </Section>
  );
}
