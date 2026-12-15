"use client";

import { Check, ChevronLeft, ChevronRight, Copy as CopyIcon, ExternalLink, Eye, Info, MoreHorizontal, Target, UserRoundCheck, UserRoundPlus, Users } from "lucide-react";
import { useTranslations } from "next-intl";
import { useCallback, useEffect, useRef, useState } from "react";
import { JupiterIcon } from "@/components/BrandIcons";
import { EmptyState, Section, StatTile } from "@/components/kit/kit";
import { Modal } from "@/components/kit/Modal";
import { WalletAvatar } from "@/components/kit/WalletAvatar";
import { Popover, PopoverContent, PopoverTrigger } from "@/components/ui/popover";
import Link from "next/link";
import { MarketIcon } from "@/components/perps/MarketIcon";
import { Segments } from "@/components/perps/Segments";
import { useMoney } from "@/components/SettingsProvider";
import { TraderRowsSkeleton } from "@/components/skeletons";
import { Input } from "@/components/ui/input";
import { useAgo } from "@/components/useAgo";
import { shortMint } from "@/lib/format.ts";
import { paperPerpHref } from "@/lib/paper/link.ts";
import { COPY_LEVERAGES, MAX_COPY_AMOUNT, MIN_COPY_AMOUNT } from "@/lib/perps/jupiterCopy.ts";
import { JUP_WINDOWS, type JupTrader, type JupWindow } from "@/lib/perps/jupiterTraders.ts";
import { cn } from "@/lib/utils";
import { useRemembered } from "@/components/useRemembered";

const PAGE = 10;
const link = "inline-flex h-9 items-center px-1 text-sm font-bold underline underline-offset-4 transition-[color,transform] hover:text-primary active:scale-95 disabled:opacity-50";

interface Follow {
  lead: string;
  mode: "copy" | "watch";
  amount: number;
  maxLeverage: number;
}

/**
 * Jupiter's most profitable active traders this week, read from the chain. On the demo account (`copy`), each row can be copied: the demo opens and closes the same
 * positions with a fixed amount of demo margin. On the live account the list is for looking, since a copy there would need the wallet to sign every trade.
 */
export function JupiterTraders({ copy = false }: { copy?: boolean }) {
  const t = useTranslations("jupTraders");
  const c = useTranslations("common");
  const fmt = useMoney();
  const [board, setBoard] = useState<Record<JupWindow, JupTrader[]> | "failed" | null>(null);
  const [window, setWindow] = useRemembered<JupWindow>("jup-traders-window", "week", JUP_WINDOWS);
  const [sort, setSort] = useRemembered<"profit" | "size">("jup-traders-sort", "profit", ["profit", "size"]);
  const [follows, setFollows] = useState<Follow[]>([]);
  const [page, setPage] = useState(0);
  const [copying, setCopying] = useState<JupTrader | null>(null);
  const [viewing, setViewing] = useState<JupTrader | null>(null);
  /** True while the rows of the page being left slide out, before the next page's rows rise in. */
  const [leaving, setLeaving] = useState(false);
  const timer = useRef<ReturnType<typeof setTimeout> | null>(null);
  useEffect(() => () => void (timer.current && clearTimeout(timer.current)), []);
  const goTo = (n: number) => {
    if (leaving) return;
    setLeaving(true);
    timer.current = setTimeout(() => {
      setPage(n);
      setLeaving(false);
    }, 190);
  };

  const load = useCallback(() => {
    let alive = true;
    fetch("/api/perps/jupiter/traders", { cache: "no-store" })
      .then((r) => (r.ok ? (r.json() as Promise<{ windows: Record<JupWindow, JupTrader[]> }>) : Promise.reject(new Error("unavailable"))))
      .then((j) => alive && setBoard(j.windows))
      .catch(() => alive && setBoard("failed"));
    return () => {
      alive = false;
    };
  }, []);
  useEffect(() => load(), [load]);
  useEffect(() => {
    if (!copy) return;
    fetch("/api/perps/jupiter/copy", { cache: "no-store" })
      .then((r) => (r.ok ? (r.json() as Promise<{ subs: Follow[] }>) : null))
      .then((j) => j && setFollows(j.subs))
      .catch(() => {});
  }, [copy]);

  const watch = async (lead: string) => {
    const res = await fetch("/api/perps/jupiter/copy", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ action: "watch", lead }) });
    if (res.ok) setFollows(((await res.json()) as { subs: Follow[] }).subs);
  };
  const stop = async (lead: string) => {
    const res = await fetch("/api/perps/jupiter/copy", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ action: "stop", lead }) });
    if (res.ok) setFollows(((await res.json()) as { subs: Follow[] }).subs);
  };
  const traders = board === "failed" ? "failed" : board ? board[window] : null;
  const list = Array.isArray(traders) ? (sort === "size" ? [...traders].sort((a, b) => b.openUsd - a.openUsd) : traders) : null;
  const windowName: Record<JupWindow, string> = { day: t("windowDay"), week: t("windowWeek"), month: t("windowMonth") };
  return (
    <Section
      title={t("title")}
      icon={JupiterIcon}
      info={t("intro")}
      headerClassName="min-h-16 flex-wrap"
      action={
        <div className="flex flex-wrap items-center gap-2 sm:justify-end">
          <Segments label={t("window")} value={window} onChange={(v) => { setWindow(v); setPage(0); }} options={JUP_WINDOWS.map((w) => ({ id: w, text: windowName[w] }))} />
          <Segments label={t("sort")} value={sort} onChange={(v) => { setSort(v); setPage(0); }} options={[{ id: "profit", text: t("sortProfit") }, { id: "size", text: t("sortSize") }]} />
        </div>
      }
    >
      {traders === "failed" ? (
        <EmptyState icon={Users} title={t("unread")} action={<button type="button" onClick={() => { setBoard(null); load(); }} className={link}>{c("tryAgain")}</button>}>
          {t("unreadText")}
        </EmptyState>
      ) : !list ? (
        <TraderRowsSkeleton rows={5} />
      ) : list.length === 0 ? (
        <EmptyState icon={Users} title={t("empty")}>{t("emptyText")}</EmptyState>
      ) : (
        <ul>
          {list.slice(page * PAGE, page * PAGE + PAGE).map((tr, j) => {
            const mode = follows.find((f) => f.lead === tr.address)?.mode ?? null;
            return (
              <li key={tr.address} style={{ "--i": j } as React.CSSProperties} className={cn(leaving ? "row-out" : "row-in", "flex flex-wrap items-center gap-x-3 gap-y-2 border-b border-border/60 px-3 py-3 sm:gap-x-4 sm:px-4 last:border-b-0")}>
                <span className="hidden w-6 shrink-0 text-xs tabular-nums text-muted-foreground sm:block">{page * PAGE + j + 1}</span>
                <button type="button" onClick={() => setViewing(tr)} aria-label={shortMint(tr.address)} className="group/who flex min-w-0 flex-1 basis-0 items-center gap-3 text-left sm:basis-40 sm:gap-4">
                  <WalletAvatar address={tr.address} size={36} />
                  <div className="min-w-0 flex-1">
                    <p className="truncate text-sm font-bold transition-colors group-hover/who:text-primary">{shortMint(tr.address)}</p>
                    <p className="truncate text-xs text-muted-foreground">{tr.open.length === 0 ? t("noneOpen") : t("openNow", { list: tr.open.slice(0, 3).map((p) => `${p.market} ${p.side}`).join(", ") })}</p>
                  </div>
                </button>
                <div className="order-last flex basis-full items-center justify-between gap-3 pl-12 sm:order-none sm:basis-auto sm:justify-start sm:pl-0">
                  <div className="sm:text-right">
                    <p className="text-sm font-bold tabular-nums text-primary">+{fmt(tr.realisedUsd, "USD")}</p>
                    <p className="text-xs text-muted-foreground">{t("realisedIn", { range: windowName[window] })}</p>
                  </div>
                </div>
                <TraderMenu name={shortMint(tr.address)} address={tr.address} copy={copy} mode={mode} onFollow={() => setCopying(tr)} onWatch={() => void watch(tr.address)} onStop={() => void stop(tr.address)} />
              </li>
            );
          })}
        </ul>
      )}
      {list && list.length > PAGE && (
        <div className="flex items-center justify-between gap-3 border-t border-border px-4 py-2">
          <button type="button" onClick={() => goTo(page - 1)} disabled={page === 0} className="group inline-flex h-9 items-center gap-1 px-1 text-sm font-bold transition-[color,transform] active:scale-95 hover:text-primary disabled:opacity-40"><ChevronLeft className="size-4 transition-transform group-hover:not-disabled:-translate-x-0.5" aria-hidden /> {t("prev")}</button>
          <span className="text-xs tabular-nums text-muted-foreground">{t("page", { page: page + 1, pages: Math.ceil(list.length / PAGE) })}</span>
          <button type="button" onClick={() => goTo(page + 1)} disabled={(page + 1) * PAGE >= list.length} className="group inline-flex h-9 items-center gap-1 px-1 text-sm font-bold transition-[color,transform] active:scale-95 hover:text-primary disabled:opacity-40">{t("next")} <ChevronRight className="size-4 transition-transform group-hover:not-disabled:translate-x-0.5" aria-hidden /></button>
        </div>
      )}
      <p className="border-t border-border px-4 py-3 text-xs leading-relaxed text-muted-foreground text-pretty">{copy ? t("noteDemo") : t("noteLive")}</p>
      {viewing && <TraderDetails trader={viewing} copy={copy} mode={follows.find((f) => f.lead === viewing.address)?.mode ?? null} onCopy={() => setCopying(viewing)} onWatch={() => void watch(viewing.address)} onClose={() => setViewing(null)} />}
      {copying && <CopyDialog trader={copying} onClose={() => setCopying(null)} onDone={(subs) => { setFollows(subs); setCopying(null); }} />}
    </Section>
  );
}

function CopyDialog({ trader, onClose, onDone }: { trader: JupTrader; onClose: () => void; onDone: (subs: Follow[]) => void }) {
  const t = useTranslations("jupTraders");
  const c = useTranslations("common");
  const [amount, setAmount] = useState("100");
  const [lev, setLev] = useState("5");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const n = Number(amount);
  const bad = !Number.isFinite(n) || n < MIN_COPY_AMOUNT || n > MAX_COPY_AMOUNT;
  const start = async () => {
    setBusy(true);
    setError(null);
    try {
      const res = await fetch("/api/perps/jupiter/copy", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ action: "follow", lead: trader.address, amount: n, maxLeverage: Number(lev) }) });
      const body = (await res.json()) as { subs?: Follow[]; error?: string };
      if (body.subs) onDone(body.subs);
      else setError(body.error ?? t("failed"));
    } catch {
      setError(t("failed"));
    }
    setBusy(false);
  };
  return (
    <Modal open onClose={onClose} title={t("copyTitle", { name: shortMint(trader.address) })} className="sm:max-w-md">
      <div className="flex flex-col gap-4">
        <p className="text-sm leading-relaxed text-muted-foreground text-pretty">{t("copyText")}</p>
        <label className="flex flex-col gap-2 text-sm font-bold">
          {t("amountLabel")}
          <Input inputMode="decimal" value={amount} onChange={(e) => setAmount(e.target.value)} aria-invalid={bad} className="h-11 rounded-none" />
          <span className={cn("text-xs font-normal", bad ? "text-destructive" : "text-muted-foreground")}>{t("amountHint", { min: MIN_COPY_AMOUNT, max: MAX_COPY_AMOUNT })}</span>
        </label>
        <div className="flex flex-col gap-2">
          <span className="text-sm font-bold">{t("levelLabel")}</span>
          <Segments label={t("levelLabel")} value={lev} onChange={setLev} options={COPY_LEVERAGES.map((l) => ({ id: String(l), text: `${l}x` }))} />
        </div>
        {error && <p role="alert" className="border border-destructive/50 bg-destructive/10 px-3 py-2 text-sm font-bold">{error}</p>}
        <div className="flex justify-end gap-4">
          <button type="button" onClick={onClose} className={link}>{c("cancel")}</button>
          <button type="button" onClick={() => void start()} disabled={bad || busy} className="cut-btn cut-btn-solid inline-flex h-11 items-center px-6 text-sm font-bold disabled:opacity-50">{t("start")}</button>
        </div>
      </div>
    </Modal>
  );
}

/** The actions on a trader row, behind three dots, as on the Hyperliquid list: copy them (on the demo), or look them up on Solscan. */
function TraderMenu({ name, address, copy, mode, onFollow, onWatch, onStop }: { name: string; address: string; copy: boolean; mode: "copy" | "watch" | null; onFollow: () => void; onWatch: () => void; onStop: () => void }) {
  const t = useTranslations("jupTraders");
  const [open, setOpen] = useState(false);
  const item = "group/item flex h-10 w-full whitespace-nowrap font-heading items-center gap-2.5 px-2.5 text-left text-sm font-bold transition-[background-color,transform] duration-150 hover:bg-secondary active:scale-[0.97] disabled:pointer-events-none disabled:opacity-40 [&_svg]:transition-transform [&_svg]:duration-200 hover:[&_svg]:translate-x-0.5";
  return (
    <Popover open={open} onOpenChange={setOpen}>
      <PopoverTrigger asChild>
        <button type="button" aria-label={t("actions", { name })} className="corners-diag corners-diag-edge group grid size-9 shrink-0 place-items-center border border-border text-muted-foreground transition-[color,border-color,transform] duration-150 hover:border-primary/50 hover:text-foreground active:scale-90">
          <MoreHorizontal className="size-4 transition-transform duration-200 group-hover:scale-110 group-data-[state=open]:rotate-90" aria-hidden />
        </button>
      </PopoverTrigger>
      <PopoverContent align="end" className="w-60 gap-0 rounded-none border border-border bg-card p-1 shadow-none ring-0">
        {copy && (
          <>
            <button type="button" disabled={mode === "copy"} onClick={() => { setOpen(false); onFollow(); }} className={item}>
              <UserRoundPlus className="size-4 shrink-0" aria-hidden /> {mode === "copy" ? t("copying") : t("copy")}
            </button>
            <button type="button" disabled={mode === "watch"} onClick={() => { setOpen(false); onWatch(); }} className={item}>
              <Eye className="size-4 shrink-0" aria-hidden /> {mode === "watch" ? t("watching") : t("watch")}
            </button>
            {mode && (
              <button type="button" onClick={() => { setOpen(false); onStop(); }} className={item}>
                <UserRoundCheck className="size-4 shrink-0 text-primary" aria-hidden /> {mode === "copy" ? t("stop") : t("stopWatching")}
              </button>
            )}
          </>
        )}
        <a href={`https://solscan.io/account/${address}`} target="_blank" rel="noreferrer" onClick={() => setOpen(false)} className={item}>
          <ExternalLink className="size-4 shrink-0" aria-hidden /> {t("view")}
        </a>
      </PopoverContent>
    </Popover>
  );
}

/** A Jupiter trader in detail: what they realised this week and what they hold now, with Copy on the demo. */
function TraderDetails({ trader, copy, mode, onCopy, onWatch, onClose }: { trader: JupTrader; copy: boolean; mode: "copy" | "watch" | null; onCopy: () => void; onWatch: () => void; onClose: () => void }) {
  const t = useTranslations("jupTraders");
  const c = useTranslations("common");
  const w = useTranslations("wallets");
  const fmt = useMoney();
  const ago = useAgo();
  const [nowSec] = useState(() => Math.floor(Date.now() / 1000));
  const [copied, setCopied] = useState(false);
  const copyAddress = () => void navigator.clipboard?.writeText(trader.address).then(() => (setCopied(true), setTimeout(() => setCopied(false), 1600)));
  return (
    <Modal
      open
      onClose={onClose}
      title={shortMint(trader.address)}
      className="gap-4 sm:max-w-xl"
      header={
        <div className="flex items-center gap-3">
          <WalletAvatar address={trader.address} size={44} />
          <div className="min-w-0 flex-1">
            <p className="flex items-center gap-1.5">
              <span className="truncate text-base font-bold">{shortMint(trader.address)}</span>
              <button type="button" onClick={copyAddress} aria-label={copied ? c("copied") : w("copyAddress")} title={copied ? c("copied") : w("copyAddress")} className="grid size-6 shrink-0 place-items-center text-muted-foreground transition-colors hover:text-primary">
                {copied ? <Check className="size-3.5 text-primary" aria-hidden /> : <CopyIcon className="size-3.5" aria-hidden />}
              </button>
              <a href={`https://solscan.io/account/${trader.address}`} target="_blank" rel="noreferrer" aria-label={t("view")} title={t("view")} className="grid size-6 shrink-0 place-items-center text-muted-foreground transition-colors hover:text-primary">
                <JupiterIcon className="size-3.5" />
              </a>
            </p>
            <p className="text-xs text-muted-foreground">{t("positionsCount", { count: trader.positions })}</p>
          </div>
        </div>
      }
      footer={
        <>
          <button type="button" onClick={onClose} className="mr-auto inline-flex h-9 items-center px-1 text-sm font-bold underline underline-offset-4 hover:text-primary">{c("cancel")}</button>
          {copy && (
            <>
              <button type="button" disabled={mode === "watch"} onClick={() => { onClose(); onWatch(); }} className="inline-flex h-11 items-center gap-2 border border-border px-4 text-sm font-bold transition-colors hover:border-primary/50 disabled:opacity-50">
                <Eye className="size-4" aria-hidden /> {mode === "watch" ? t("watching") : t("watch")}
              </button>
              <button type="button" disabled={mode === "copy"} onClick={() => { onClose(); onCopy(); }} className="cut-btn cut-btn-solid inline-flex h-11 items-center gap-2 px-6 text-sm font-bold transition-transform active:scale-[0.97] disabled:opacity-50">
                <UserRoundPlus className="size-4" aria-hidden /> {mode === "copy" ? t("copying") : t("copy")}
              </button>
            </>
          )}
        </>
      }
    >
      <div className="flex flex-col gap-5">
        <StatTile icon={Target} label={t("realised")} value={`+${fmt(trader.realisedUsd, "USD")}`} tone="good" hint={t("openSize", { amount: fmt(trader.openUsd, "USD") })} />
        <section aria-label={t("openPositions")} className="flex flex-col gap-2">
          <h3 className="text-sm font-bold">{t("openPositions")}</h3>
          {trader.open.length === 0 ? (
            <p className="flex items-start gap-2 text-sm text-muted-foreground"><Info className="mt-0.5 size-3.5 shrink-0" aria-hidden /> {t("noneOpen")}</p>
          ) : (
            <ul className="border border-border">
              {trader.open.map((p) => (
                <li key={`${p.market}:${p.side}`} className="flex items-center gap-3 border-b border-border/60 px-3 py-2.5 text-sm last:border-b-0">
                  <MarketIcon market={p.market} symbol={p.market} size={28} />
                  <Link href={paperPerpHref(p.market)} onClick={onClose} className="font-bold underline-offset-4 hover:text-primary hover:underline">{p.market}</Link>
                  <span className={cn("border px-1.5 text-xs font-bold", p.side === "long" ? "border-primary/40 bg-primary/10 text-primary" : "border-destructive/40 bg-destructive/10 text-destructive")}>{p.side === "long" ? t("long") : t("short")}</span>
                  <span className="ml-auto tabular-nums">{fmt(p.sizeUsd, "USD")}</span>
                </li>
              ))}
            </ul>
          )}
        </section>
        {trader.recent && trader.recent.length > 0 && (
          <section aria-label={t("recent")} className="flex flex-col gap-2">
            <h3 className="text-sm font-bold">{t("recent")}</h3>
            <ul className="border border-border">
              {trader.recent.map((p, i) => (
                <li key={`${p.market}:${p.side}:${i}`} className="flex flex-wrap items-center gap-x-3 gap-y-1 border-b border-border/60 px-3 py-2.5 text-sm last:border-b-0">
                  <MarketIcon market={p.market} symbol={p.market} size={24} />
                  <span className="font-bold">{p.market}</span>
                  <span className={cn("border px-1.5 text-xs font-bold", p.side === "long" ? "border-primary/40 bg-primary/10 text-primary" : "border-destructive/40 bg-destructive/10 text-destructive")}>{p.side === "long" ? t("long") : t("short")}</span>
                  <span className="text-xs text-muted-foreground">{p.sizeUsd > 0 ? t("stillOpen") : t("closed")} · {ago(p.updatedAt, nowSec)}</span>
                  <span className={cn("ml-auto font-bold tabular-nums", p.realisedUsd >= 0 ? "text-primary" : "text-destructive")}>{p.realisedUsd > 0 ? "+" : ""}{fmt(p.realisedUsd, "USD")}</span>
                </li>
              ))}
            </ul>
          </section>
        )}
        <p className="text-xs leading-relaxed text-muted-foreground text-pretty">{t("detailNote")}</p>
      </div>
    </Modal>
  );
}
