"use client";

import { Check, Copy, Info, MousePointerClick, Target, UserRoundPlus } from "lucide-react";
import Link from "next/link";
import { useTranslations } from "next-intl";
import { useEffect, useState } from "react";
import { HyperliquidIcon } from "@/components/BrandIcons";
import { StatTile } from "@/components/kit/kit";
import { Modal } from "@/components/kit/Modal";
import { WalletAvatar } from "@/components/kit/WalletAvatar";
import { MarketIcon } from "@/components/perps/MarketIcon";
import { useMoney } from "@/components/SettingsProvider";
import { RowsSkeleton } from "@/components/skeletons";
import { shortMint } from "@/lib/format.ts";
import { paperPerpHref } from "@/lib/paper/link.ts";
import type { LiveFill, LivePosition } from "@/lib/perps/hyperliquid.ts";
import { WINDOWS, type Trader, type Window } from "@/lib/perps/traders.ts";
import { cn } from "@/lib/utils";
import { useRemembered } from "@/components/useRemembered";

interface Detail {
  accountValue: number;
  positions: LivePosition[];
  fills: LiveFill[];
}

/** A perps ticker that opens its asset page; a spot pair or unnamed spot market is just text. */
function Ticker({ coin, onClose }: { coin: string; onClose: () => void }) {
  if (coin.startsWith("@") || coin.includes("/")) return <strong>{coin}</strong>;
  return (
    <Link href={paperPerpHref(coin)} onClick={onClose} className="font-bold underline-offset-4 hover:text-primary hover:underline">
      {coin}
    </Link>
  );
}

/** A Hyperliquid trader in detail: their results over each period, what they hold now and their latest trades, with Follow and Watch only. */
export function TraderDialog({ trader, following, onFollow, onClose }: { trader: Trader; following: boolean; watching: boolean; onFollow: () => void; onWatch: () => void; onClose: () => void }) {
  const t = useTranslations("perps");
  const c = useTranslations("common");
  const w = useTranslations("wallets");
  const fmt = useMoney();
  const [copied, setCopied] = useState(false);
  const [period, setPeriod] = useRemembered<Window>("trader-period", "month", WINDOWS);
  const copyAddress = () => void navigator.clipboard?.writeText(trader.address).then(() => (setCopied(true), setTimeout(() => setCopied(false), 1600)));
  const [detail, setDetail] = useState<Detail | "failed" | null>(null);
  useEffect(() => {
    let alive = true;
    fetch(`/api/perps/trader?address=${trader.address}`, { cache: "no-store" })
      .then((r) => (r.ok ? r.json() : Promise.reject(new Error("failed"))))
      .then((j: Detail) => alive && setDetail(j))
      .catch(() => alive && setDetail("failed"));
    return () => {
      alive = false;
    };
  }, [trader.address]);
  const windowName: Record<Window, string> = { day: t("tradersDay"), week: t("tradersWeek"), month: t("tradersMonth"), allTime: t("tradersAll") };
  const name = trader.name || shortMint(trader.address);
  const tone = (n: number) => (n >= 0 ? "text-primary" : "text-destructive");
  const sign = (n: number) => (n > 0 ? "+" : "");
  return (
    <Modal
      open
      onClose={onClose}
      title={name}
      className="gap-4 sm:max-w-xl"
      header={
        <div className="flex items-center gap-3">
                  <WalletAvatar address={trader.address} size={44} />
                  <div className="min-w-0 flex-1">
                    <p className="flex items-center gap-1.5">
                      <span className="truncate text-base font-bold">{name}</span>
                      <button type="button" onClick={copyAddress} aria-label={copied ? c("copied") : w("copyAddress")} title={copied ? c("copied") : w("copyAddress")} className="grid size-6 shrink-0 place-items-center text-muted-foreground transition-colors hover:text-primary">
                        {copied ? <Check className="size-3.5 text-primary" aria-hidden /> : <Copy className="size-3.5" aria-hidden />}
                      </button>
                      <a href={`https://app.hyperliquid.xyz/explorer/${trader.address}`} target="_blank" rel="noreferrer" aria-label={t("tradersView")} title={t("tradersView")} className="grid size-6 shrink-0 place-items-center text-muted-foreground transition-colors hover:text-primary">
                        <HyperliquidIcon className="size-3.5" />
                      </a>
                    </p>
                    {trader.name && <p className="truncate text-xs text-muted-foreground">{shortMint(trader.address)}</p>}
                    <p className="text-xs tabular-nums text-muted-foreground">{t("tradersAccount", { value: fmt(detail && detail !== "failed" ? detail.accountValue : trader.accountValue, "USD") })}</p>
                  </div>
                </div>
      }
      footer={
        <>
          <button type="button" onClick={onClose} className="mr-auto inline-flex h-9 items-center px-1 text-sm font-bold underline underline-offset-4 hover:text-primary">{c("cancel")}</button>
          <button type="button" disabled={following} onClick={() => { onClose(); onFollow(); }} className="cut-btn cut-btn-solid inline-flex h-11 items-center gap-2 px-6 text-sm font-bold transition-transform active:scale-[0.97] disabled:opacity-50">
            <UserRoundPlus className="size-4" aria-hidden /> {following ? t("tradersCopying") : t("tradersCopy")}
          </button>
        </>
      }
    >
      <div className="flex flex-col gap-5">
        <StatTile
          icon={Target}
          label={`${t("tradersReturn")} · ${windowName[period]}`}
          action={
            <button
              type="button"
              onClick={() => setPeriod(WINDOWS[(WINDOWS.indexOf(period) + 1) % WINDOWS.length])}
              aria-label={t("tradersWindow")}
              className="flex h-5 items-center gap-1 whitespace-nowrap border border-border px-1.5 text-[10px] font-bold leading-none text-muted-foreground transition-colors hover:bg-secondary hover:text-foreground"
            >
              <MousePointerClick className="size-3" aria-hidden />
              {windowName[WINDOWS[(WINDOWS.indexOf(period) + 1) % WINDOWS.length]]}
            </button>
          }
          value={`${sign(trader.pnl[period])}${fmt(trader.pnl[period], "USD")}`}
          tone={trader.pnl[period] >= 0 ? "good" : "bad"}
          hint={`${sign(trader.roi[period])}${(trader.roi[period] * 100).toFixed(0)}% · ${t("hotVolume", { amount: fmt(trader.volume[period], "USD") })}`}
        />

        <section aria-label={t("traderPositions")} className="flex flex-col gap-2">
          <h3 className="text-sm font-bold">{t("traderPositions")}</h3>
          {detail === "failed" ? (
            <p className="text-sm text-muted-foreground">{t("traderUnread")}</p>
          ) : !detail ? (
            <RowsSkeleton rows={3} />
          ) : detail.positions.length === 0 ? (
            <p className="flex items-start gap-2 text-sm text-muted-foreground"><Info className="mt-0.5 size-3.5 shrink-0" aria-hidden /> {t("traderNoPositions")}</p>
          ) : (
            <ul className="border border-border">
              {detail.positions.map((p) => (
                <li key={p.coin} className="flex items-center gap-3 border-b border-border/60 px-3 py-2.5 last:border-b-0">
                  <MarketIcon market={p.coin} symbol={p.coin} size={28} />
                  <div className="min-w-0 flex-1">
                    <p className="text-sm font-bold">
                      <Ticker coin={p.coin} onClose={onClose} /> <span className={p.side === "long" ? "text-primary" : "text-destructive"}>{t(p.side === "long" ? "copyLong" : "copyShort")} {p.leverage}x</span>
                    </p>
                    <p className="text-xs text-muted-foreground">{t("traderEntry", { size: p.size, price: fmt(p.entryPx, "USD") })}</p>
                  </div>
                  <div className="text-right">
                    <p className={cn("text-sm font-bold tabular-nums", tone(p.unrealizedPnl))}>
                      {sign(p.unrealizedPnl)}
                      {fmt(p.unrealizedPnl, "USD")}
                    </p>
                    <p className="text-xs tabular-nums text-muted-foreground">{p.roePct.toFixed(1)}%</p>
                  </div>
                </li>
              ))}
            </ul>
          )}
        </section>

        <section aria-label={t("traderFills")} className="flex flex-col gap-2">
          <h3 className="text-sm font-bold">{t("traderFills")}</h3>
          {detail === "failed" ? null : !detail ? (
            <RowsSkeleton rows={3} />
          ) : detail.fills.length === 0 ? (
            <p className="text-sm text-muted-foreground">{t("traderNoFills")}</p>
          ) : (
            <ul className="border border-border">
              {detail.fills.map((f) => (
                <li key={`${f.oid}:${f.tid}`} className="flex items-center justify-between gap-3 border-b border-border/60 px-3 py-2 text-sm last:border-b-0">
                  <span className="flex min-w-0 flex-1 items-center gap-2 truncate">
                    <MarketIcon market={f.coin} symbol={f.coin} size={20} />
                    <span className="truncate">
                      <Ticker coin={f.coin} onClose={onClose} /> <span className="text-muted-foreground">{f.dir}</span>
                    </span>
                  </span>
                  <span className="text-xs tabular-nums text-muted-foreground">{new Date(f.time).toLocaleString(undefined, { month: "short", day: "numeric", hour: "2-digit", minute: "2-digit" })}</span>
                  <span className={cn("w-24 text-right text-xs font-bold tabular-nums", f.closedPnl === 0 ? "text-muted-foreground" : tone(f.closedPnl))}>
                    {f.closedPnl === 0 ? fmt(f.px, "USD") : `${sign(f.closedPnl)}${fmt(f.closedPnl, "USD")}`}
                  </span>
                </li>
              ))}
            </ul>
          )}
        </section>
      </div>

    </Modal>
  );
}
