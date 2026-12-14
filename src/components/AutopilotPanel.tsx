"use client";

import { useEffect, useState } from "react";
import { useTranslations } from "next-intl";
import { Bot, Check, CircleDollarSign, Gauge, Layers, ListChecks, ShieldCheck, TrendingDown, Vault } from "lucide-react";
import { useDemoMode } from "@/components/demo/demoMode";
import { GainPill, Pill, Section, StatTile, Toggle } from "@/components/kit/kit";
import { UnitInput } from "@/components/perps/ExitFields";
import { AGENT_EVENT } from "@/components/AgentChat";
import { AgentLogo } from "@/components/AgentLogo";
import { Popover, PopoverContent, PopoverTrigger } from "@/components/ui/popover";
import { PROVIDER_ICONS } from "@/components/perps/ProviderMark";
import { SignInGate } from "@/components/SignInGate";
import { useMoney } from "@/components/SettingsProvider";
import { JournalSkeleton } from "@/components/skeletons";
import { useAgo } from "@/components/useAgo";
import { useMe } from "@/components/useMe";
import { planFor, STEADY_CEILING_MONTHLY } from "@/lib/autopilot/plan.ts";
import { DEFAULT_RULES, exportStrategy, importStrategy, MODE_RULES, RULE_RANGES, type StrategyRules } from "@/lib/autopilot/share.ts";
import type { RunView } from "@/lib/autopilot/view.ts";
import type { AutopilotEvent, Mode, Venue } from "@/lib/autopilot/types.ts";
import { cn } from "@/lib/utils";

const quiet = "inline-flex h-10 items-center gap-2 border border-border px-3 text-sm font-bold transition-colors hover:border-primary/50 disabled:pointer-events-none disabled:opacity-50 whitespace-nowrap";
const solid = "cut-btn cut-btn-solid inline-flex h-11 items-center justify-center gap-2 whitespace-nowrap px-6 text-sm font-bold disabled:opacity-50";
const VENUES: { id: Venue; name: string }[] = [
  { id: "hyperliquid", name: "Hyperliquid" },
  { id: "jupiter", name: "Jupiter" },
  { id: "strike", name: "Strike Finance" },
];
/** A venue's own mark, as the Perps screens draw it. */
function VenueIcon({ venue }: { venue: Venue }) {
  const Icon = PROVIDER_ICONS[venue];
  return <Icon className="size-4 shrink-0" />;
}
const TIER_TONE = { realistic: "good", ambitious: "warn", extreme: "bad" } as const;
const signed = (n: number) => `${n > 0 ? "+" : ""}${n}%`;

/** One thing Autopilot did, as a sentence in the person's language. */
function EventLine({ e, now }: { e: AutopilotEvent; now: number }) {
  const t = useTranslations("autopilot");
  const money = useMoney();
  const ago = useAgo();
  const d = e.data;
  const usd = (n: unknown) => money(Number(n) || 0, "USD");
  const values: Record<string, string | number> = { ...d };
  if (d.side === "long" || d.side === "short") values.side = t(`side_${d.side}`);
  for (const k of ["margin", "capital", "pnl", "result", "gain"]) if (k in d) values[k] = usd(d[k]);
  const good = (typeof d.pnl === "number" && d.pnl > 0) || (typeof d.result === "number" && d.result > 0) || e.code === "target";
  const bad = e.code === "liquidated" || e.code === "drawdown" || e.code === "stop" || (typeof d.pnl === "number" && d.pnl < 0);
  return (
    <li className="flex items-start gap-3 border-b border-border/60 px-4 py-3 last:border-b-0">
      <span aria-hidden className={cn("mt-1.5 size-2 shrink-0 border", good ? "border-primary bg-primary" : bad ? "border-destructive bg-destructive" : "border-muted-foreground bg-background")} />
      <p className="min-w-0 flex-1 text-sm leading-relaxed text-pretty">{t(`event.${e.code}`, values)}</p>
      <span className="shrink-0 text-xs text-muted-foreground">{ago(e.at, now)}</span>
    </li>
  );
}

const link = "text-sm font-bold text-muted-foreground underline underline-offset-4 hover:text-primary";

/** Saves a strategy as a JSON file, to keep or to send to someone else. */
function ExportStrategy({ mode, rules }: { mode: Mode; rules?: StrategyRules }) {
  const t = useTranslations("autopilot");
  function save() {
    const url = URL.createObjectURL(new Blob([exportStrategy(mode, rules)], { type: "application/json" }));
    const a = document.createElement("a");
    a.href = url;
    a.download = `stryke-strategy-${mode}.json`;
    a.click();
    URL.revokeObjectURL(url);
  }
  return (
    <button type="button" className={link} onClick={save}>
      {t("exportJson")}
    </button>
  );
}

/** The person's CoTraders that are awake, to choose which one reports a run. */
function useCotraders(): { id: string; name: string; logo: string; isDefault: boolean }[] {
  const [agents, setAgents] = useState<{ id: string; name: string; logo: string; isDefault: boolean }[]>([]);
  useEffect(() => {
    let alive = true;
    fetch("/api/agent", { cache: "no-store" })
      .then((r) => (r.ok ? r.json() : null))
      .then((j: { agents?: { id: string; name: string; logo: string; isDefault: boolean; asleep?: boolean }[] } | null) => alive && j?.agents && setAgents(j.agents.filter((a) => !a.asleep)))
      .catch(() => {});
    return () => {
      alive = false;
    };
  }, []);
  return agents;
}

/** The form that starts a run: a budget, a target and a time, how hard that goal is, and how it will trade. */
function Setup({ onStarted }: { onStarted: (run: RunView) => void }) {
  const t = useTranslations("autopilot");
  const [budget, setBudget] = useState("1000");
  const [target, setTarget] = useState("20");
  const [days, setDays] = useState("30");
  const [mode, setMode] = useState<Mode>("active");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [rules, setRules] = useState<Record<string, string>>(() => Object.fromEntries(Object.entries(DEFAULT_RULES).map(([k, v]) => [k, String(v)])));
  const [real, setReal] = useState(false);
  const agents = useCotraders();
  const [picked, setPicked] = useState<string | null>(null);
  const [choosing, setChoosing] = useState(false);
  const reporter = agents.find((a) => a.id === picked) ?? agents.find((a) => a.isDefault) ?? agents[0];
  const [wallet, setWallet] = useState("");
  const [venue, setVenue] = useState<Venue>("hyperliquid");
  // Demo mode never places real orders, so the switch is not offered there.
  const demo = useDemoMode() === true;
  const live = !demo && real && mode === "active";
  const [imported, setImported] = useState<boolean | null>(null);
  const rulesN = Object.fromEntries(Object.entries(rules).map(([k, v]) => [k, Number(v)])) as StrategyRules;
  const rulesOk = Object.entries(RULE_RANGES).every(([k, [min, max]]) => Number.isInteger(rulesN[k as keyof StrategyRules]) && rulesN[k as keyof StrategyRules] >= min && rulesN[k as keyof StrategyRules] <= max);

  async function load(file: File | undefined) {
    if (!file) return;
    // A strategy is a few hundred bytes: anything far larger is not one, and is not read.
    const read = file.size <= 2000 ? importStrategy(await file.text()) : null;
    setImported(read !== null);
    if (!read) return;
    setMode(read.mode);
    setRules(Object.fromEntries(Object.entries(read.rules).map(([k, v]) => [k, String(v)])));
  }
  const targetN = Number(target);
  const daysN = Number(days);
  const ok = Number(budget) >= 100 && targetN >= 1 && targetN <= 100 && Number.isInteger(daysN) && daysN >= 3 && daysN <= 90 && rulesOk && (!live || venue !== "hyperliquid" || /^0x[0-9a-fA-F]{40}$/.test(wallet.trim()));
  const plan = ok ? planFor(targetN, daysN) : null;

  async function start() {
    setBusy(true);
    setError("");
    try {
      const res = await fetch("/api/autopilot", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ budget: Number(budget), targetPct: targetN, days: daysN, mode, rules: rulesN, ...(reporter ? { agentId: reporter.id } : {}), ...(live ? (venue === "hyperliquid" ? { wallet: wallet.trim() } : { venue }) : venue !== "hyperliquid" ? { practiceVenue: venue } : {}) }) });
      const j = (await res.json()) as { run?: RunView; error?: string };
      if (!res.ok || !j.run) setError(j.error ?? t("startFailed"));
      else onStarted(j.run);
    } catch {
      setError(t("startFailed"));
    } finally {
      setBusy(false);
    }
  }

  const modes: { id: Mode; Icon: typeof ShieldCheck }[] = [
    { id: "steady", Icon: ShieldCheck },
    { id: "active", Icon: Gauge },
  ];
  return (
    <Section title={t("setupTitle")} icon={Bot} info={t("setupInfo")}>
      <div className="flex flex-col gap-6 p-4 sm:p-5">
        <div className="grid gap-4 sm:grid-cols-3">
          {[
            { id: "budget", label: t("budget"), value: budget, set: setBudget, unit: "USD" },
            { id: "target", label: t("target"), value: target, set: setTarget, unit: "%" },
            { id: "days", label: t("time"), value: days, set: setDays, unit: t("days") },
          ].map((f) => (
            <div key={f.id} className="flex flex-col gap-1.5">
              <span className="text-xs font-bold text-muted-foreground">{f.label}</span>
              <UnitInput value={f.value} onChange={f.set} unit={f.unit} label={f.label} />
            </div>
          ))}
        </div>

        <div className="flex flex-col gap-2">
          <span className="text-sm font-bold">{t("provider")}</span>
          <div role="radiogroup" aria-label={t("provider")} className="flex flex-wrap gap-2">
            {VENUES.map((v) => (
              <button key={v.id} type="button" role="radio" aria-checked={venue === v.id} onClick={() => { setVenue(v.id); if (v.id !== "hyperliquid") setMode("active"); }} className={cn(quiet, venue === v.id && "border-primary text-primary")}>
                <VenueIcon venue={v.id} />
                {v.name}
              </button>
            ))}
          </div>
          {!live && venue !== "hyperliquid" && <p className="text-sm text-muted-foreground text-pretty">{t(`practice_${venue}`)}</p>}
        </div>

        <div role="radiogroup" aria-label={t("mode")} className="grid gap-3 sm:grid-cols-2">
          {modes.map(({ id, Icon }) => (
            <button key={id} type="button" role="radio" aria-checked={mode === id} disabled={id === "steady" && venue !== "hyperliquid"} onClick={() => setMode(id)} className={cn("flex flex-col gap-2 border bg-secondary p-4 text-left transition-colors disabled:pointer-events-none disabled:opacity-50", mode === id ? "border-primary" : "border-border hover:border-primary/50")}>
              <span className="flex items-center gap-2 text-sm font-bold">
                <Icon className="size-4 text-primary" aria-hidden /> {t(`mode_${id}`)}
              </span>
              <span className="text-sm leading-relaxed text-muted-foreground text-pretty">{t(`mode_${id}_text`)}</span>
            </button>
          ))}
        </div>

        <div className="flex flex-col gap-3">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <span className="text-sm font-bold">{t("strategyTitle")}</span>
            <span className="flex items-center gap-4">
              <label className={cn(link, "cursor-pointer focus-within:text-primary")}>
                {t("importJson")}
                <input type="file" accept="application/json,.json" className="sr-only" onChange={(e) => { void load(e.target.files?.[0]); e.target.value = ""; }} />
              </label>
              {rulesOk && <ExportStrategy mode={mode} rules={rulesN} />}
            </span>
          </div>
          <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
            {MODE_RULES[mode].map((k) => (
              <div key={k} className="flex flex-col gap-1.5">
                <span className="text-xs font-bold text-muted-foreground">
                  {t(`rule_${k}`)} ({RULE_RANGES[k][0]}–{RULE_RANGES[k][1]})
                </span>
                <UnitInput value={rules[k]} onChange={(v) => setRules((r) => ({ ...r, [k]: v }))} unit="%" label={t(`rule_${k}`)} />
              </div>
            ))}
          </div>
          {imported !== null && <p role="status" className={cn("text-sm", imported ? "text-primary" : "text-destructive")}>{imported ? t("importDone") : t("importBad")}</p>}
        </div>

        {reporter && (
          <div className="flex items-center gap-3 border border-border bg-background/40 p-3">
            <AgentLogo logo={reporter.logo} size={32} />
            <p className="min-w-0 flex-1 text-sm text-pretty">{t("keepsYouPosted", { name: reporter.name })}</p>
            {agents.length > 1 && (
              <Popover open={choosing} onOpenChange={setChoosing}>
                <PopoverTrigger className={link}>{t("change")}</PopoverTrigger>
                <PopoverContent align="end" className="w-56 gap-0 rounded-none p-1">
                  {agents.map((a) => (
                    <button key={a.id} type="button" aria-pressed={a.id === reporter.id} onClick={() => { setPicked(a.id); setChoosing(false); }} className="flex w-full items-center gap-3 p-2 text-left text-sm font-bold hover:bg-secondary">
                      <AgentLogo logo={a.logo} size={24} />
                      <span className="min-w-0 flex-1 truncate">{a.name}</span>
                      {a.id === reporter.id && <Check className="size-4 shrink-0 text-primary" aria-hidden />}
                    </button>
                  ))}
                </PopoverContent>
              </Popover>
            )}
          </div>
        )}

        {mode === "active" && !demo && (
          <div className="flex flex-col gap-3">
            <div className="flex items-center justify-between gap-3">
              <span className="text-sm font-bold">{t("realTitle")}</span>
              <Toggle on={real} onChange={setReal} label={t("realTitle")} />
            </div>
            {live && (
              <>
                <p className="text-sm text-muted-foreground text-pretty">{t(`warn_${venue}`, { name: reporter?.name ?? "CoTrader" })}</p>
                {venue === "hyperliquid" && <input value={wallet} onChange={(e) => setWallet(e.target.value)} placeholder={t("realWallet")} aria-label={t("realWallet")} className="h-11 border border-border bg-transparent px-3 text-sm outline-none focus:border-primary" />}
              </>
            )}
          </div>
        )}

        {plan && (
          <div className="flex flex-col gap-2 border border-border bg-background/40 p-4">
            <div className="flex flex-wrap items-center gap-2">
              <Pill tone={TIER_TONE[plan.tier]}>{t(`tier_${plan.tier}`)}</Pill>
              <span className="text-sm text-pretty">{t(`planText_${plan.tier}`, { monthly: plan.monthlyPct })}</span>
            </div>
            {mode === "steady" && !plan.steadyCanReach && <p className="text-sm text-muted-foreground text-pretty">{t("steadyWarn", { ceiling: STEADY_CEILING_MONTHLY })}</p>}
            <p className="text-xs text-muted-foreground text-pretty">{t("limitsLine", { leverage: plan.maxLeverage, position: rulesN.positionPct, drawdown: rulesN.drawdownPct })}</p>
          </div>
        )}

        {error && <p role="alert" className="border border-destructive/50 bg-destructive/10 px-3.5 py-3 text-sm font-bold">{error}</p>}
        <div className="flex flex-wrap items-center gap-4">
          <button type="button" onClick={() => void start()} disabled={!ok || busy} className={solid}>{live ? t("startReal") : t("start")}</button>
          {!demo && <p className="text-xs text-muted-foreground text-pretty">{t(live ? "realNote" : "practiceNote")}</p>}
        </div>
      </div>
    </Section>
  );
}

/** The screen while a run exists: how far it is, what it holds, what it did, and the controls. */
function Dashboard({ run, now, onChange, onNew }: { run: RunView; now: number; onChange: (run: RunView) => void; onNew: () => void }) {
  const t = useTranslations("autopilot");
  const money = useMoney();
  const demo = useDemoMode() === true;
  const reporter = useCotraders().find((a) => a.id === run.agentId);
  const [busy, setBusy] = useState(false);
  const [confirm, setConfirm] = useState(false);
  const [error, setError] = useState("");
  const live = run.status === "running" || run.status === "paused";
  const c = run.config;

  async function control(action: "pause" | "resume" | "stop") {
    setBusy(true);
    setError("");
    try {
      const res = await fetch("/api/autopilot/control", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ action }) });
      const j = (await res.json()) as { run?: RunView; error?: string };
      if (!res.ok || !j.run) setError(j.error ?? t("controlFailed"));
      else {
        onChange(j.run);
        setConfirm(false);
      }
    } catch {
      setError(t("controlFailed"));
    } finally {
      setBusy(false);
    }
  }

  const pct = Math.max(0, Math.min(100, run.progressPct));
  return (
    <div className="flex flex-col gap-6">
      <div className="flex flex-wrap items-center gap-3">
        <Pill tone={run.status === "running" ? "good" : run.status === "target_hit" ? "good" : run.status === "paused" ? "warn" : "muted"}>{t(`status_${run.status}`)}</Pill>
        <span className="text-sm text-muted-foreground">{t(`mode_${c.mode}`)}</span>
        {reporter && (
          <button type="button" onClick={() => window.dispatchEvent(new CustomEvent(AGENT_EVENT, { detail: { id: reporter.id } }))} className={cn(quiet, "h-9")}>
            <AgentLogo logo={reporter.logo} size={20} />
            {t("openChat", { name: reporter.name })}
          </button>
        )}
        <div className="ml-auto flex flex-wrap items-center gap-3">
          {live && (
            <>
              <button type="button" disabled={busy} onClick={() => void control(run.status === "running" ? "pause" : "resume")} className={quiet}>{run.status === "running" ? t("pause") : t("resume")}</button>
              {confirm ? (
                <>
                  <button type="button" disabled={busy} onClick={() => void control("stop")} className={cn(quiet, "border-destructive/60 text-destructive hover:border-destructive")}>{t("stopConfirm")}</button>
                  <button type="button" disabled={busy} onClick={() => setConfirm(false)} className="text-sm font-bold text-muted-foreground underline-offset-4 hover:underline">{t("cancel")}</button>
                </>
              ) : (
                <button type="button" disabled={busy} onClick={() => setConfirm(true)} className={cn(quiet, "text-destructive")}>{t("stop")}</button>
              )}
            </>
          )}
          {!live && <button type="button" onClick={onNew} className={solid}>{t("newRun")}</button>}
        </div>
      </div>
      {error && <p role="alert" className="border border-destructive/50 bg-destructive/10 px-3.5 py-3 text-sm font-bold">{error}</p>}

      <div className="grid auto-rows-fr grid-cols-2 gap-3 lg:grid-cols-4">
        <StatTile icon={CircleDollarSign} label={t("tileWorth")} value={money(run.equity, "USD")} hint={t("tileWorthHint", { budget: money(c.budget, "USD") })} />
        <StatTile icon={Gauge} label={t("tileGain")} value={signed(run.gainPct)} tone={run.gainPct > 0 ? "good" : run.gainPct < 0 ? "bad" : undefined} hint={t("tileGainHint", { target: c.targetPct })} />
        <StatTile icon={Vault} label={t("tileVault")} value={money(run.vault, "USD")} hint={t("tileVaultHint")} />
        <StatTile icon={TrendingDown} label={t("tileDrop")} value={`${run.drawdownPct}%`} hint={t("tileDropHint", { limit: c.maxDrawdownPct })} hintBad={run.drawdownPct >= c.maxDrawdownPct * 0.7} />
      </div>

      <div className="flex flex-col gap-2 border border-border bg-secondary p-4">
        <div className="flex items-baseline justify-between gap-3 text-sm">
          <span className="font-bold">{t("progress")}</span>
          <span className="tabular-nums text-muted-foreground">{t("progressText", { pct: run.progressPct })}</span>
        </div>
        <div role="progressbar" aria-valuemin={0} aria-valuemax={100} aria-valuenow={pct} aria-label={t("progress")} className="h-2 bg-background">
          <div className="h-full bg-primary transition-[width] duration-500 motion-reduce:transition-none" style={{ width: `${pct}%` }} />
        </div>
      </div>

      {(run.positions.length > 0 || run.carry.length > 0) && (
        <Section title={t("holdingsTitle")} icon={Layers}>
          <ul>
            {run.positions.map((p) => (
              <li key={p.id} className="flex flex-wrap items-center gap-x-4 gap-y-1 border-b border-border/60 px-4 py-3 text-sm last:border-b-0">
                <span className="font-bold">{p.symbol}</span>
                <Pill tone={p.side === "long" ? "good" : "bad"}>{t(`side_${p.side}`)} {p.leverage}x</Pill>
                <span className="text-muted-foreground">{money(p.marginIn, "USD")}</span>
                <span className="ml-auto">{p.roePct === null ? null : <GainPill pct={p.roePct} />}</span>
              </li>
            ))}
            {run.carry.map((l) => (
              <li key={l.id} className="flex flex-wrap items-center gap-x-4 gap-y-1 border-b border-border/60 px-4 py-3 text-sm last:border-b-0">
                <span className="font-bold">{l.symbol}</span>
                <Pill>{t("hedged")}</Pill>
                <span className="text-muted-foreground">{t("eachSide", { amount: money(l.capital, "USD") })}</span>
                <span className="ml-auto tabular-nums text-muted-foreground">{t("fundingEarned", { amount: money(l.funding, "USD") })}</span>
              </li>
            ))}
          </ul>
        </Section>
      )}

      <Section title={t("feedTitle")} icon={ListChecks}>
        {run.events.length === 0 ? <p className="px-4 py-6 text-sm text-muted-foreground text-pretty">{t("feedEmpty")}</p> : <ul>{run.events.map((e, i) => <EventLine key={`${e.at}-${e.code}-${i}`} e={e} now={now} />)}</ul>}
      </Section>

      <Section title={t("limitsTitle")} icon={ShieldCheck} info={t("limitsInfo")}>
        <dl className="grid gap-x-8 gap-y-3 p-4 text-sm sm:grid-cols-3">
          {[
            [t("limitLeverage"), `${c.maxLeverage}x`],
            [t("limitPosition"), `${c.maxPositionPct}%`],
            [t("limitDrawdown"), `${c.maxDrawdownPct}%`],
          ].map(([k, v]) => (
            <div key={k} className="flex flex-col gap-0.5">
              <dt className="text-xs text-muted-foreground">{k}</dt>
              <dd className="font-bold tabular-nums">{v}</dd>
            </div>
          ))}
        </dl>
      </Section>
      <div className="flex flex-wrap items-center justify-between gap-3">
        {demo && !run.wallet ? <span /> : <p className="text-xs text-muted-foreground text-pretty">{t(run.wallet ? "realNote" : "practiceNote")}</p>}
        <ExportStrategy mode={c.mode} rules={c.rules} />
      </div>
    </div>
  );
}

/** The Autopilot screen: start a run, then follow it. */
export function AutopilotPanel() {
  const t = useTranslations("autopilot");
  const me = useMe();
  const signedIn = me !== undefined && me !== null;
  const [run, setRun] = useState<RunView | null | undefined>(undefined);
  const [failed, setFailed] = useState(false);
  const [now, setNow] = useState(() => Math.floor(Date.now() / 1000));
  const [starting, setStarting] = useState(false);

  const live = run?.status === "running" || run?.status === "paused";
  // Read the run when signed in, and again every 20 seconds while one is going.
  useEffect(() => {
    if (!signedIn) return;
    let cancelled = false;
    const load = () =>
      fetch("/api/autopilot", { cache: "no-store" })
        .then((res) => {
          if (!res.ok) throw new Error(String(res.status));
          return res.json() as Promise<{ run: RunView | null }>;
        })
        .then((j) => {
          if (cancelled) return;
          setRun(j.run);
          setNow(Math.floor(Date.now() / 1000));
          setFailed(false);
        })
        .catch(() => {
          if (!cancelled) setFailed(true);
        });
    void load();
    const id = live ? setInterval(() => void load(), 20_000) : undefined;
    return () => {
      cancelled = true;
      if (id) clearInterval(id);
    };
  }, [signedIn, live]);

  if (me === undefined) return <JournalSkeleton />;
  if (me === null) return <SignInGate text={t("gate")} />;
  if (failed && run === undefined) return <p role="alert" className="border border-destructive/50 bg-destructive/10 px-3.5 py-3 text-sm font-bold">{t("failed")}</p>;
  if (run === undefined) return <JournalSkeleton />;
  if (run === null || starting) {
    return (
      <Setup
        onStarted={(r) => {
          setRun(r);
          setStarting(false);
        }}
      />
    );
  }
  return <Dashboard run={run} now={now} onChange={setRun} onNew={() => setStarting(true)} />;
}
