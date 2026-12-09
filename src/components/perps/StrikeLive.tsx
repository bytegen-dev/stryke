"use client";

import { Check, Copy, KeyRound, Layers, Settings, Target, Wallet } from "lucide-react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useTranslations } from "next-intl";
import { useCallback, useEffect, useMemo, useState } from "react";
import { EmptyState, Section, StatTile } from "@/components/kit/kit";
import { Modal } from "@/components/kit/Modal";
import { MarketIcon } from "@/components/perps/MarketIcon";
import { MarkLoader } from "@/components/MarkLoader";
import { PerpsSettingsDialog } from "@/components/perps/PerpsSettingsDialog";
import { useMoney } from "@/components/SettingsProvider";
import { PerpsSkeleton } from "@/components/skeletons";
import { Input } from "@/components/ui/input";
import type { StrikeMarket } from "@/app/api/perps/strike/markets/route";
import { cn } from "@/lib/utils";

interface Account {
  available_balance?: string;
  margin_balance?: string;
  total_margin?: string;
  unrealized_pnl?: string;
}
interface Position {
  id: number;
  symbol: string;
  size: string;
  entry_price: string;
  leverage: number;
  upnl: string;
  liquidation_price: string;
}
type Key = { state: "none" | "pending" | "ready"; publicKey?: string };

const quiet = "inline-flex h-10 items-center gap-2 border border-border px-3 text-sm font-bold transition-colors hover:border-primary/50 disabled:pointer-events-none disabled:opacity-50";
const solid = "cut-btn cut-btn-solid inline-flex h-11 items-center justify-center gap-2 whitespace-nowrap px-5 text-sm font-bold disabled:opacity-50";
const num = (s: string | undefined) => (s === undefined ? 0 : Number(s) || 0);

/** Live perps on Strike Finance, traded with an API wallet (a key that can trade but never withdraw) that this app keeps sealed on its server. */
export function StrikeLive({ net = "mainnet" }: { net?: "mainnet" | "testnet" }) {
  const q = net === "testnet" ? "?net=testnet" : "";
  const t = useTranslations("perps");
  const money = useMoney();
  const [key, setKey] = useState<Key | null>(null);
  const [data, setData] = useState<{ account: Account; positions: Position[] } | null>(null);
  const [problem, setProblem] = useState<string | null>(null);
  const [busy, setBusy] = useState<string | null>(null);
  const [ordering, setOrdering] = useState(false);
  const [settings, setSettings] = useState(false);
  const [copied, setCopied] = useState(false);

  const loadKey = useCallback(async () => {
    try {
      const r = await fetch(`/api/perps/strike/key${q}`, { cache: "no-store" });
      if (r.ok) setKey((await r.json()) as Key);
    } catch {
      /* keep what is shown */
    }
  }, [q]);
  const loadAccount = useCallback(async () => {
    try {
      const r = await fetch(`/api/perps/strike/account${q}`, { cache: "no-store" });
      const j = (await r.json().catch(() => null)) as { account?: Account; positions?: Position[]; error?: string } | null;
      if (r.ok && j?.account) {
        setData({ account: j.account, positions: j.positions ?? [] });
        setProblem(null);
      } else setProblem(j?.error ?? t("strikeUnread"));
    } catch {
      setProblem(t("strikeUnread"));
    }
  }, [t, q]);
  useEffect(() => {
    const id = setTimeout(() => void loadKey(), 0);
    return () => clearTimeout(id);
  }, [loadKey]);
  useEffect(() => {
    if (key?.state !== "ready") return;
    const first = setTimeout(() => void loadAccount(), 0);
    const id = window.setInterval(() => document.visibilityState === "visible" && void loadAccount(), 15_000);
    return () => {
      clearTimeout(first);
      window.clearInterval(id);
    };
  }, [key?.state, loadAccount]);

  const step = async (s: "start" | "check") => {
    setBusy(s);
    setProblem(null);
    try {
      const r = await fetch("/api/perps/strike/key", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ step: s, net }) });
      const j = (await r.json().catch(() => null)) as { error?: string } | null;
      if (!r.ok) setProblem(j?.error ?? t("strikeFailed"));
      await loadKey();
    } finally {
      setBusy(null);
    }
  };
  const remove = async () => {
    setBusy("remove");
    await fetch(`/api/perps/strike/key${q}`, { method: "DELETE" }).catch(() => {});
    setData(null);
    await loadKey();
    setBusy(null);
  };
  const close = async (p: Position) => {
    setBusy(`close:${p.id}`);
    setProblem(null);
    const size = Math.abs(num(p.size));
    try {
      const r = await fetch("/api/perps/strike/order", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ symbol: p.symbol, side: num(p.size) > 0 ? "sell" : "buy", type: "market", size: String(size), reduceOnly: true, net }) });
      const j = (await r.json().catch(() => null)) as { error?: string } | null;
      if (!r.ok) setProblem(j?.error ?? t("strikeFailed"));
      else setTimeout(() => void loadAccount(), 1500);
    } finally {
      setBusy(null);
    }
  };

  if (key === null) return <PerpsSkeleton search={false} />;

  if (key.state !== "ready") {
    return (
      <Section title={net === "testnet" ? t("strikeTestTitle") : t("strikeConnectTitle")} icon={KeyRound} info={t("strikeConnectInfo")}>
        <div className="flex flex-col gap-4 p-4">
          {key.state === "none" ? (
            <>
              <p className="text-sm text-muted-foreground text-pretty">{t("strikeConnectText")}</p>
              <button type="button" onClick={() => void step("start")} disabled={busy !== null} className={cn(solid, "w-fit")}>
                {busy === "start" && <MarkLoader className="size-4" />}
                {t("strikeCreate")}
              </button>
            </>
          ) : (
            <>
              <p className="text-sm text-pretty">{t("strikeRegisterText")}</p>
              <div className="flex flex-col gap-1.5">
                <span className="text-sm font-bold">{t("strikePublicKey")}</span>
                <div className="flex h-11 items-center border border-border bg-background/40">
                  <code className="min-w-0 flex-1 truncate px-3 text-xs">{key.publicKey}</code>
                  <button type="button" onClick={() => { void navigator.clipboard?.writeText(key.publicKey ?? ""); setCopied(true); setTimeout(() => setCopied(false), 1500); }} aria-label={t("strikeCopy")} className="grid size-11 shrink-0 place-items-center border-l border-border text-muted-foreground hover:text-foreground">
                    {copied ? <Check className="size-4" aria-hidden /> : <Copy className="size-4" aria-hidden />}
                  </button>
                </div>
              </div>
              <div className="flex flex-wrap items-center gap-x-5 gap-y-3">
                <button type="button" onClick={() => void step("check")} disabled={busy !== null} className={solid}>
                  {busy === "check" && <MarkLoader className="size-4" />}
                  {t("strikeCheck")}
                </button>
                <button type="button" onClick={() => void remove()} disabled={busy !== null} className="text-sm font-bold underline underline-offset-4 hover:text-primary">{t("strikeStartOver")}</button>
                {net === "mainnet" && <a href="https://app.strikefinance.org/api-keys" target="_blank" rel="noopener noreferrer" className="w-fit text-sm font-bold underline underline-offset-4 hover:text-primary">
                {t("strikeOpenKeys")} <span className="sr-only">{t("newTab")}</span>
              </a>}
              </div>
            </>
          )}
          {problem && <p role="alert" className="text-sm text-destructive text-pretty">{problem}</p>}
        </div>
      </Section>
    );
  }

  if (!data) return problem ? <p role="alert" className="text-sm text-destructive text-pretty">{problem}</p> : <PerpsSkeleton search={false} />;
  const { account, positions } = data;
  const upnl = num(account.unrealized_pnl);
  return (
    <div className="flex flex-col gap-6">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <button type="button" onClick={() => setOrdering(true)} className={solid}>{t("strikeNewPosition")}</button>
        <button type="button" onClick={() => setSettings(true)} className={quiet}><Settings className="size-4" aria-hidden /> {t("options")}</button>
      </div>
      <div className="grid grid-cols-2 gap-4 lg:grid-cols-4">
        <StatTile icon={Wallet} label={t("strikeAvailable")} value={money(num(account.available_balance), "USD")} />
        <StatTile icon={Layers} label={t("strikeMarginUsed")} value={money(num(account.total_margin), "USD")} />
        <StatTile icon={Target} label={t("strikeUnrealized")} value={money(upnl, "USD")} tone={upnl > 0.005 ? "good" : upnl < -0.005 ? "bad" : undefined} />
        <StatTile icon={Wallet} label={t("strikeEquity")} value={money(num(account.margin_balance), "USD")} />
      </div>
      <Section title={t("strikePositions")} icon={Layers}>
        {positions.length === 0 ? (
          <EmptyState icon={Layers} title={t("strikeNone")} action={<button type="button" onClick={() => setOrdering(true)} className="text-sm font-bold underline underline-offset-4 hover:text-primary">{t("strikeNewPosition")}</button>}>
            {t("strikeNoneText")}
          </EmptyState>
        ) : (
          <ul className="flex flex-col divide-y divide-border">
            {positions.map((p) => {
              const long = num(p.size) > 0;
              const pnl = num(p.upnl);
              return (
                <li key={p.id} className="flex flex-wrap items-center gap-x-4 gap-y-3 px-4 py-3">
                  <div className="flex min-w-0 flex-1 basis-56 flex-col gap-1">
                    <p className="flex flex-wrap items-center gap-x-2 text-sm font-bold"><Link href={net === "testnet" ? `/demo/perp/${p.symbol.replace("-USD", "")}` : `/perps/strike/${p.symbol}`} className="flex items-center gap-2 hover:text-primary"><MarketIcon market={p.symbol.replace("-USD", "")} symbol={p.symbol.replace("-USD", "")} size={22} />{p.symbol.replace("-USD", "")}</Link> <span className={cn("text-xs", long ? "text-primary" : "text-destructive")}>{long ? t("strikeLong") : t("strikeShort")} {p.leverage}x</span></p>
                    <p className="text-xs text-muted-foreground">{t("strikePositionLine", { size: Math.abs(num(p.size)), entry: money(num(p.entry_price), "USD"), liq: money(num(p.liquidation_price), "USD") })}</p>
                  </div>
                  <span className={cn("text-sm font-bold tabular-nums", pnl >= 0 ? "text-primary" : "text-destructive")}>{pnl >= 0 ? "+" : ""}{money(pnl, "USD")}</span>
                  <button type="button" onClick={() => void close(p)} disabled={busy !== null} className={quiet}>
                    {busy === `close:${p.id}` && <MarkLoader className="size-4" />}
                    {t("strikeClose")}
                  </button>
                </li>
              );
            })}
          </ul>
        )}
      </Section>
      {problem && <p role="alert" className="text-sm text-destructive text-pretty">{problem}</p>}
      <button type="button" onClick={() => void remove()} disabled={busy !== null} className="w-fit text-sm font-bold text-muted-foreground underline underline-offset-4 hover:text-foreground">{t("strikeDisconnect")}</button>
      {ordering && <StrikeOrder net={net} onClose={() => setOrdering(false)} onDone={() => { setOrdering(false); setTimeout(() => void loadAccount(), 1500); }} available={num(account.available_balance)} />}
      <PerpsSettingsDialog open={settings} onClose={() => setSettings(false)} mode={net === "testnet" ? "demo" : "live"} />
    </div>
  );
}

/** A market order on one Strike market: the side, how much position to open in dollars, and the leverage. */
export function StrikeOrder({ net, initial, onClose, onDone, available }: { net: "mainnet" | "testnet"; /** A market already chosen, as on its own page: the order opens for it. Without one, the list opens the market's page. */ initial?: StrikeMarket; onClose: () => void; onDone: () => void; available: number }) {
  const t = useTranslations("perps");
  const money = useMoney();
  const [markets, setMarkets] = useState<StrikeMarket[] | null>(null);
  const [query, setQuery] = useState("");
  const router = useRouter();
  const [pick, setPick] = useState<StrikeMarket | null>(initial ?? null);
  const [side, setSide] = useState<"buy" | "sell">("buy");
  const [usd, setUsd] = useState("");
  const [lev, setLev] = useState(String(Math.min(10, initial?.maxLeverage ?? 10)));
  const [busy, setBusy] = useState(false);
  const [problem, setProblem] = useState<string | null>(null);
  useEffect(() => {
    fetch(`/api/perps/strike/markets${net === "testnet" ? "?net=testnet" : ""}`, { cache: "no-store" })
      .then((r) => (r.ok ? r.json() : null))
      .then((j: { markets: StrikeMarket[] } | null) => setMarkets(j?.markets ?? []))
      .catch(() => setMarkets([]));
  }, []);
  const shown = useMemo(() => (markets ?? []).filter((m) => !query.trim() || m.symbol.toLowerCase().includes(query.trim().toLowerCase()) || m.name.toLowerCase().includes(query.trim().toLowerCase())).slice(0, 60), [markets, query]);
  const notional = Number(usd);
  const leverage = Math.floor(Number(lev));
  const ok = pick !== null && Number.isFinite(notional) && notional > 0 && Number.isFinite(leverage) && leverage >= 1 && leverage <= pick.maxLeverage && notional / leverage <= available;
  const submit = async () => {
    if (!pick || !ok || busy) return;
    setBusy(true);
    setProblem(null);
    try {
      const size = (notional / pick.price).toFixed(6).replace(/0+$/, "").replace(/\.$/, "");
      const r = await fetch("/api/perps/strike/order", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ symbol: pick.symbol, side, type: "market", size, leverage, net }) });
      const j = (await r.json().catch(() => null)) as { error?: string } | null;
      if (!r.ok) setProblem(j?.error ?? t("strikeFailed"));
      else onDone();
    } catch {
      setProblem(t("strikeFailed"));
    } finally {
      setBusy(false);
    }
  };
  return (
    <Modal open onClose={onClose} title={t("strikeNewPosition")}>
      <div className="flex flex-col gap-4">
        {!pick ? (
          <>
            <Input value={query} onChange={(e) => setQuery(e.target.value)} placeholder={t("strikeSearch")} aria-label={t("strikeSearch")} className="h-11 rounded-none" />
            {markets === null ? <MarkLoader className="size-5" /> : (
              <ul className="flex max-h-72 flex-col divide-y divide-border overflow-y-auto border border-border [scrollbar-width:none]">
                {shown.map((m) => (
                  <li key={m.symbol}>
                    <button type="button" onClick={() => router.push(net === "testnet" ? `/demo/perp/${m.symbol.replace("-USD", "")}` : `/perps/strike/${m.symbol}`)} className="flex w-full items-center justify-between gap-3 px-3 py-2.5 text-left text-sm transition-colors hover:bg-secondary">
                      <span className="flex items-center gap-2.5 font-bold"><MarketIcon market={m.symbol.replace("-USD", "")} symbol={m.symbol.replace("-USD", "")} size={24} />{m.symbol.replace("-USD", "")}</span>
                      <span className="text-xs text-muted-foreground tabular-nums">{money(m.price, "USD")} · {t("strikeUpTo", { max: m.maxLeverage })}</span>
                    </button>
                  </li>
                ))}
              </ul>
            )}
          </>
        ) : (
          <>
            <button type="button" onClick={() => setPick(null)} className="flex w-fit items-center gap-2.5 text-sm font-bold underline underline-offset-4 hover:text-primary"><MarketIcon market={pick.symbol.replace("-USD", "")} symbol={pick.symbol.replace("-USD", "")} size={24} />{pick.symbol.replace("-USD", "")} · {money(pick.price, "USD")}</button>
            <div role="radiogroup" aria-label={t("strikeSide")} className="grid grid-cols-2 gap-2">
              {(["buy", "sell"] as const).map((s) => (
                <button key={s} type="button" role="radio" aria-checked={side === s} onClick={() => setSide(s)} className={cn("h-11 border text-sm font-bold transition-colors", side === s ? (s === "buy" ? "border-primary bg-primary/10 text-primary" : "border-destructive bg-destructive/10 text-destructive") : "border-border text-muted-foreground hover:border-foreground/30")}>
                  {s === "buy" ? t("strikeLong") : t("strikeShort")}
                </button>
              ))}
            </div>
            <label className="flex flex-col gap-1.5">
              <span className="text-sm font-bold">{t("strikeSize")}</span>
              <Input inputMode="decimal" value={usd} onChange={(e) => setUsd(e.target.value.replace(/[^0-9.]/g, ""))} placeholder="100" className="h-11 rounded-none" />
            </label>
            <label className="flex flex-col gap-1.5">
              <span className="flex items-baseline justify-between text-sm font-bold">{t("strikeLeverage")} <span className="text-xs font-normal text-muted-foreground">{t("strikeUpTo", { max: pick.maxLeverage })}</span></span>
              <Input inputMode="numeric" value={lev} onChange={(e) => setLev(e.target.value.replace(/[^0-9]/g, ""))} className="h-11 rounded-none" />
            </label>
            {Number.isFinite(notional) && notional > 0 && leverage >= 1 && <p className="text-xs text-muted-foreground">{t("strikeMarginNeeded", { margin: money(notional / leverage, "USD"), available: money(available, "USD") })}</p>}
            {problem && <p role="alert" className="text-sm text-destructive text-pretty">{problem}</p>}
            <button type="button" onClick={() => void submit()} disabled={!ok || busy} className={cn(solid, "w-full")}>
              {busy && <MarkLoader className="size-4" />}
              {side === "buy" ? t("strikeOpenLong") : t("strikeOpenShort")}
            </button>
          </>
        )}
      </div>
    </Modal>
  );
}
