"use client";

import { ChevronDown, Check, Square, UserRoundCheck } from "lucide-react";
import { useTranslations } from "next-intl";
import { useCallback, useEffect, useState } from "react";
import { Section, Toggle } from "@/components/kit/kit";
import { Modal } from "@/components/kit/Modal";
import { WalletAvatar } from "@/components/kit/WalletAvatar";
import { MarkLoader } from "@/components/MarkLoader";
import { UnitInput } from "@/components/perps/ExitFields";
import { HotMarkets } from "@/components/perps/HotMarkets";
import { PerpTraders } from "@/components/perps/PerpTraders";
import { useMoney } from "@/components/SettingsProvider";
import { shortMint } from "@/lib/format.ts";
import type { CopyEvent, CopySub } from "@/lib/copy/store.ts";
import { DEFAULT_LEVERAGE, MIN_AMOUNT, type CopySizing } from "@/lib/perps/copy.ts";
import type { Trader } from "@/lib/perps/traders.ts";
import { COPY_REVIEW_EVENT } from "@/lib/paper/events.ts";
import { cn } from "@/lib/utils";

const link = "inline-flex h-9 items-center px-1 text-sm font-bold underline underline-offset-4 transition-[color,transform] hover:text-primary active:scale-95 disabled:opacity-50";
const WINDOW_MS = 2 * 60_000;

interface Data {
  subs: CopySub[];
  events: CopyEvent[];
  demo: { equity: number; balance: number; positions: { market: string; symbol: string; side: string; unrealizedPnl?: number }[] };
}

const nameOf = (s: { lead: string; leadName: string }) => s.leadName || shortMint(s.lead);

/**
 * Copy trading for one account: `live` trades the chosen wallet on Hyperliquid, `demo` trades a practice account kept on our server. The copying itself runs on the server,
 * with this page closed; this is where it is set up, where a copy that asks first waits for a yes, and where what happened is listed.
 */
export function CopyTrading({ mode, wallet, ready = true, openTrader, onTraderClosed }: { mode: "live" | "demo"; wallet?: string; ready?: boolean; /** A trader found by search, whose details open at once. */ openTrader?: Trader | null; onTraderClosed?: () => void }) {
  const t = useTranslations("perps");
  const fmt = useMoney();
  const [data, setData] = useState<Data | null>(null);
  const [now, setNow] = useState(0);
  const [lead, setLead] = useState<{ trader: Trader; watch: boolean } | null>(null);
  const [busy, setBusy] = useState<string | null>(null);

  const load = useCallback(async () => {
    try {
      const res = await fetch("/api/perps/copy", { cache: "no-store" });
      if (res.ok) setData((await res.json()) as Data);
    } catch {
      /* the next poll tries again */
    }
  }, []);
  useEffect(() => {
    const tick = () => {
      setNow(Date.now());
      void load();
    };
    const first = setTimeout(tick, 0);
    // A hidden tab does not poll: what is shown is only a view of what the server does by itself.
    const id = setInterval(() => document.visibilityState === "visible" && tick(), 8_000);
    return () => {
      clearTimeout(first);
      clearInterval(id);
    };
  }, [load]);

  const mine = (s: CopySub) => s.status === "active" && (s.mode === "watch" || (s.mode === mode && (mode === "demo" || s.wallet === wallet?.toLowerCase())));
  const subs = (data?.subs ?? []).filter(mine);
  const ids = new Set(subs.map((s) => s.id));
  const pending = (data?.events ?? []).filter((e) => e.status === "pending" && ids.has(e.subId) && now > 0 && now - e.createdAt < WINDOW_MS);

  const patch = async (url: string, init: RequestInit, id: string) => {
    setBusy(id);
    await fetch(url, { ...init, headers: { "content-type": "application/json" } }).catch(() => null);
    await load();
    setBusy(null);
  };
  const answer = (e: CopyEvent, approve: boolean) => patch(`/api/perps/copy/events/${e.id}`, { method: "POST", body: JSON.stringify({ approve }) }, e.id);
  const sentence = (e: CopyEvent) => e.orders.map((o) => (o.action === "open" ? t("copyDoOpen", { market: o.market, side: t(o.side === "long" ? "copyLong" : "copyShort"), amount: fmt(o.margin, "USD") }) : t("copyDoClose", { market: o.market, percent: Math.round(o.fraction * 100) }))).join(", ");

  return (
    <div className="flex flex-col gap-6">
      {pending.length > 0 && (
        <Section title={t("copyAsking")} icon={UserRoundCheck}>
          <ul>
            {pending.map((e) => (
              <li key={e.id} className="flex flex-wrap items-center gap-x-4 gap-y-2 border-b border-border/60 px-4 py-3 last:border-b-0">
                <div className="min-w-0 flex-1 basis-48">
                  <p className="text-sm font-bold">{t("copyTraded", { name: nameOf(subs.find((s) => s.id === e.subId) ?? { lead: "", leadName: "" }), market: e.market })}</p>
                  <p className="text-xs text-muted-foreground">{sentence(e)}</p>
                </div>
                <div className="flex shrink-0 items-center gap-3">
                  <button type="button" disabled={busy === e.id} onClick={() => void answer(e, false)} className={link}>{t("copySkip")}</button>
                  <button type="button" disabled={busy === e.id} onClick={() => window.dispatchEvent(new CustomEvent(COPY_REVIEW_EVENT, { detail: { id: e.id } }))} className="cut-btn cut-btn-solid inline-flex h-9 items-center gap-2 px-4 text-sm font-bold transition-transform active:scale-[0.97] disabled:opacity-50">
                    <Check className="size-4 transition-transform group-hover:scale-110" aria-hidden /> {t("copyConfirm")}
                  </button>
                </div>
              </li>
            ))}
          </ul>
        </Section>
      )}

      {subs.length > 0 && <Section title={t("copyYours")} icon={UserRoundCheck} action={mode === "demo" && data ? <span className="text-xs text-muted-foreground">{t("copyDemoEquity", { amount: fmt(data.demo.equity, "USD") })}</span> : undefined}>
        {(
          <ul>
            {subs.map((s) => (
              <li key={s.id} className="flex flex-wrap items-center gap-x-4 gap-y-3 border-b border-border/60 px-4 py-3 last:border-b-0">
                <WalletAvatar address={s.lead} size={36} />
                <div className="min-w-0 flex-1 basis-40">
                  <p className="truncate text-sm font-bold">{nameOf(s)}</p>
                  <p className="text-xs text-muted-foreground">{s.mode === "watch" ? t("copyWatchSummary") : t(s.settings.sizing === "fixed" ? "copySummaryFixed" : "copySummaryRatio", { amount: fmt(s.settings.amount, "USD"), leverage: s.settings.leverage })}</p>
                </div>
                <label className="flex items-center gap-2 text-xs text-muted-foreground">
                  {s.mode === "watch" ? t("copyNotify") : t("copyAskFirst")}
                  <Toggle on={s.mode === "watch" ? s.notify : s.confirm || s.mode === "demo"} label={s.mode === "watch" ? t("copyNotify") : t("copyAskFirst")} onChange={(on) => void patch(`/api/perps/copy/${s.id}`, { method: "PATCH", body: JSON.stringify(s.mode === "watch" ? { notify: on } : { confirm: on }) }, s.id)} disabled={busy === s.id || s.mode === "demo"} />
                </label>
                <button type="button" disabled={busy === s.id} onClick={() => void patch(`/api/perps/copy/${s.id}`, { method: "DELETE" }, s.id)} className={cn(link, "gap-1.5 no-underline hover:underline")}>
                  <Square className="size-3.5" aria-hidden /> {t("copyStop")}
                </button>
              </li>
            ))}
          </ul>
        )}
      </Section>}

      {/* Desktop: the traders on the left and hot markets on the right, joined with no gap. */}
      <div className="grid gap-6 lg:grid-cols-[minmax(0,1fr)_minmax(0,24rem)] lg:items-stretch lg:gap-0">
        <PerpTraders className="lg:border-r-0" openTrader={openTrader} onTraderClosed={onTraderClosed} copying={subs.filter((s) => s.mode !== "watch").map((s) => s.lead)} watching={subs.filter((s) => s.mode === "watch").map((s) => s.lead)} onCopy={(tr) => setLead({ trader: tr, watch: false })} onWatch={(tr) => setLead({ trader: tr, watch: true })} />
        <div className="flex flex-col gap-6 lg:gap-0">
          <HotMarkets className="lg:flex-1" />
        </div>
      </div>
      {lead && <CopyDialog key={lead.trader.address + lead.watch} mode={lead.watch ? "watch" : mode} wallet={wallet} ready={ready} trader={lead.trader} onClose={() => setLead(null)} onDone={() => { setLead(null); void load(); }} />}
    </div>
  );
}

function CopyDialog({ mode, wallet, ready, trader, onClose, onDone }: { mode: "live" | "demo" | "watch"; wallet?: string; ready: boolean; trader: Trader; onClose: () => void; onDone: () => void }) {
  const t = useTranslations("perps");
  const c = useTranslations("common");
  const [sizing, setSizing] = useState<CopySizing>("ratio");
  const [amount, setAmount] = useState(mode === "demo" ? "1000" : "100");
  const [leverage, setLeverage] = useState(String(DEFAULT_LEVERAGE));
  const [maxEntry, setMaxEntry] = useState("");
  const [skip, setSkip] = useState("");
  const [confirm, setConfirm] = useState(false);
  const [notify, setNotify] = useState(true);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const submit = async () => {
    setBusy(true);
    setError(null);
    try {
      const res = await fetch("/api/perps/copy", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ mode, wallet, lead: trader.address, leadName: trader.name, confirm, notify, sizing, amount: Number(amount), leverage: Number(leverage), maxEntry: maxEntry === "" ? undefined : Number(maxEntry), skip: skip.split(",").map((x) => x.trim().toUpperCase()).filter(Boolean) }),
      });
      const j = (await res.json().catch(() => ({}))) as { error?: string };
      if (!res.ok) setError(j.error ?? t("copyFailed"));
      else onDone();
    } catch {
      setError(t("copyFailed"));
    }
    setBusy(false);
  };

  const [more, setMore] = useState(false);
  if (mode === "watch") {
    return (
      <Modal open onClose={() => !busy && onClose()} title={t("copyWatchTitle", { name: trader.name || shortMint(trader.address) })} className="gap-4 sm:max-w-md">
        <div className="flex flex-col gap-4">
          <p className="text-sm leading-relaxed text-muted-foreground text-pretty">{t("copyWatchText")}</p>
          <label className="flex items-center justify-between gap-4">
            <span className="flex flex-col gap-0.5">
              <strong className="text-sm">{t("copyNotify")}</strong>
              <span className="text-xs text-muted-foreground text-pretty">{t("copyNotifyText")}</span>
            </span>
            <Toggle on={notify} onChange={setNotify} label={t("copyNotify")} />
          </label>
          {error && <p role="alert" className="border border-destructive/50 bg-destructive/10 px-3 py-2 text-sm font-bold">{error}</p>}
          <div className="flex flex-wrap items-center justify-end gap-3">
            <button type="button" onClick={onClose} disabled={busy} className={link}>{c("cancel")}</button>
            <button type="button" onClick={() => void submit()} disabled={busy} className="cut-btn cut-btn-solid inline-flex h-11 items-center gap-2 px-6 text-sm font-bold transition-transform active:scale-[0.97] disabled:opacity-50">
              {busy && <MarkLoader className="size-4" />} {t("copyStartWatching")}
            </button>
          </div>
        </div>
      </Modal>
    );
  }
  const tab = (id: CopySizing, text: string) => (
    <button key={id} type="button" aria-pressed={sizing === id} onClick={() => setSizing(id)} className={cn("h-9 flex-1 px-2 text-xs font-bold transition-colors", sizing === id ? "bg-primary/20 text-primary" : "text-muted-foreground hover:bg-secondary")}>{text}</button>
  );
  return (
    <Modal open onClose={() => !busy && onClose()} title={t("copyDialogTitle", { name: trader.name || shortMint(trader.address) })} className="gap-4 sm:max-w-md">
      <div className="flex flex-col gap-4">
        <div className="grid grid-cols-2 gap-3">
          <Field label={t("copyAmountRatio")}>
            <UnitInput value={amount} onChange={setAmount} unit="USDC" label={t("copyAmountRatio")} />
          </Field>
          <Field label={t("copyLeverage")}>
            <UnitInput value={leverage} onChange={setLeverage} unit="x" label={t("copyLeverage")} />
          </Field>
        </div>
        <label className="flex items-center justify-between gap-4">
          <span className="flex flex-col gap-0.5">
            <strong className="text-sm">{t("copyAskFirst")}</strong>
            <span className="text-xs text-muted-foreground text-pretty">{t("copyAskFirstText")}</span>
          </span>
          <Toggle on={mode === "demo" || confirm} onChange={setConfirm} label={t("copyAskFirst")} disabled={mode === "demo"} />
        </label>
        <button type="button" onClick={() => setMore(!more)} aria-expanded={more} className="inline-flex w-fit items-center gap-1.5 text-sm font-bold text-muted-foreground transition-[color,transform] hover:text-foreground active:scale-95">
          {t("copyMore")} <ChevronDown className={cn("size-4 transition-transform", more && "rotate-180")} aria-hidden />
        </button>
        {more && (
          <div className="flex flex-col gap-4 border-l-2 border-border pl-4">
            <div role="group" aria-label={t("copySizing")} className="flex divide-x divide-border border border-border">
              {tab("ratio", t("copySizeRatio"))}
              {tab("fixed", t("copySizeFixed"))}
            </div>
            <p className="text-xs leading-relaxed text-muted-foreground">{t(sizing === "ratio" ? "copySizeRatioText" : "copySizeFixedText")}</p>
            <Field label={t("copyMaxEntry")}>
              <UnitInput value={maxEntry} onChange={setMaxEntry} unit="USDC" label={t("copyMaxEntry")} placeholder={amount} />
            </Field>
            <Field label={t("copySkipLabel")}>
              <input value={skip} onChange={(e) => setSkip(e.target.value)} placeholder="DOGE, PEPE" aria-label={t("copySkipLabel")} className="h-11 w-full border border-input bg-background/60 px-3 text-sm" />
            </Field>
          </div>
        )}
        <p className="text-xs leading-relaxed text-muted-foreground">{t(mode === "live" ? "copyRiskLive" : "copyRiskDemo", { min: MIN_AMOUNT })}</p>
        {mode === "live" && !ready && <p role="alert" className="border border-border bg-secondary px-3 py-2 text-sm">{t("copyNeedsTrading")}</p>}
        {error && <p role="alert" className="border border-destructive/50 bg-destructive/10 px-3 py-2 text-sm font-bold">{error}</p>}
        <div className="flex flex-wrap items-center justify-end gap-3">
          <button type="button" onClick={onClose} disabled={busy} className={link}>{c("cancel")}</button>
          <button type="button" onClick={() => void submit()} disabled={busy || (mode === "live" && !ready)} className="cut-btn cut-btn-solid inline-flex h-11 items-center gap-2 px-6 text-sm font-bold transition-transform active:scale-[0.97] disabled:opacity-50">
            {busy && <MarkLoader className="size-4" />} {t("copyStart")}
          </button>
        </div>
      </div>
    </Modal>
  );
}

function Field({ label, children }: { label: string; children: React.ReactNode }) {
  return (
    <div className="flex flex-col gap-1.5">
      <span className="text-xs font-bold text-muted-foreground">{label}</span>
      {children}
    </div>
  );
}
