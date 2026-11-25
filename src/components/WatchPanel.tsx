"use client";

import { useCallback, useEffect, useState } from "react";
import { AddWalletDialog } from "@/components/AddWalletDialog";
import { ConnectButton } from "@/components/ConnectButton";
import { EmptyState, Pill, StatTile, Toggle } from "@/components/kit/kit";
import { Modal } from "@/components/kit/Modal";
import { WalletAvatar } from "@/components/kit/WalletAvatar";
import { PositionRows } from "@/components/PositionRows";
import { WatchSkeleton } from "@/components/skeletons";
import { MarkLoader } from "@/components/MarkLoader";
import { Input } from "@/components/ui/input";
import { useMoney } from "@/components/SettingsProvider";
import { useMe } from "@/components/useMe";
import { ago } from "@/lib/ago.ts";
import type { Rules } from "@/lib/cotrader/rules.ts";
import { shortMint } from "@/lib/format.ts";
import { ArrowDownRight, Check, Copy, ExternalLink, Radar, Plus, RefreshCw, Scissors, ShieldAlert, Target, TrendingDown, Wallet, X, Eye } from "lucide-react";
import type { PublicWatch } from "@/lib/watch/public.ts";
import { cn } from "@/lib/utils";

/** How often a watched wallet is checked while this page is open. */
const CHECK_EVERY_MS = 60_000;

interface Data {
  watches: PublicWatch[];
  alerts: unknown[];
  max: number;
}

const offset = () => -new Date().getTimezoneOffset();

/**
 * The CoTrader's watch page: pick a wallet to watch, set your own rules, and see the positions it found and the alerts the rules have raised. The page checks the
 * wallet when it opens and every minute while it stays open (a check reads only what is new); the scheduler and Helius webhooks check it when the page is closed, and
 * alerts reach the person as push notifications.
 */
export function WatchPanel() {
  const me = useMe();
  const [data, setData] = useState<Data | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [checking, setChecking] = useState(false);
  const [adding, setAdding] = useState(false);
  const [now, setNow] = useState(() => Math.floor(Date.now() / 1000));

  const load = useCallback(async () => {
    try {
      const res = await fetch("/api/watch", { cache: "no-store" });
      if (!res.ok) {
        setError("Couldn't load your wallets. Check your connection and try again.");
        return;
      }
      const next = (await res.json()) as Data;
      setData(next);
      setNow(Math.floor(Date.now() / 1000));
    } catch {
      setError("Couldn't load your wallets. Check your connection and try again."); // the next check tries again
    }
  }, []);

  const check = useCallback(async () => {
    setChecking(true);
    try {
      const res = await fetch("/api/watch/check", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ utcOffsetMinutes: offset() }) });
      const j = (await res.json().catch(() => null)) as { error?: unknown; results?: { error?: unknown }[] } | null;
      if (!res.ok) setError(typeof j?.error === "string" ? j.error : "Couldn't check your wallet.");
      else setError(j?.results?.find((r) => typeof r.error === "string")?.error as string | undefined ?? null);
      await load();
    } catch {
      setError("Couldn't reach the server. Check your connection.");
    } finally {
      setChecking(false);
    }
  }, [load]);

  // When signed in: load what there is, check once, and check again every minute while the page is open and in view.
  const signedIn = me !== undefined && me !== null;
  useEffect(() => {
    if (!signedIn) return;
    let alive = true;
    void (async () => {
      await load();
      if (alive) await check();
    })();
    const timer = setInterval(() => {
      if (document.visibilityState === "visible") void check();
    }, CHECK_EVERY_MS);
    return () => {
      alive = false;
      clearInterval(timer);
    };
  }, [signedIn, load, check]);

  // "/watch?add=1" (the Overview's button) opens the dialog straight away, and then drops the mark from the address so a reload does not open it again.
  useEffect(() => {
    if (!signedIn || typeof window === "undefined" || !new URLSearchParams(window.location.search).has("add")) return;
    window.history.replaceState(null, "", window.location.pathname);
    const id = setTimeout(() => setAdding(true), 0);
    return () => clearTimeout(id);
  }, [signedIn]);

  /** A wallet was added (the dialog did it): show it and read it straight away. */
  async function added() {
    await load();
    void check();
  }

  async function stop(id: string) {
    await fetch("/api/watch/remove", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ id }) });
    await load();
  }

  if (me === undefined) return <WatchSkeleton />;
  if (me === null) {
    return (
      <section className="flex max-w-xl flex-col gap-4 border border-border bg-secondary p-5 sm:p-6" aria-label="Sign in">
        <h2 className="text-lg font-bold">Connect your wallet to start</h2>
        <p className="text-sm leading-relaxed text-muted-foreground">The CoTrader watches a wallet for you. Connect yours first, so your wallets and rules are kept for you.</p>
        <ConnectButton align="start" />
      </section>
    );
  }

  return (
    <div className="flex flex-col gap-8">
      {error && (
        <p role="alert" className="border border-destructive/50 bg-destructive/10 px-3.5 py-3 text-sm font-bold">
          {error}
        </p>
      )}

      {data === null && !error && <WatchSkeleton />}

      {data !== null && data.watches.length === 0 ? (
        <div className="cut-card">
          <EmptyState
            icon={Wallet}
            title="Which wallet do you trade with, or wish to track?"
            action={
              <button type="button" onClick={() => setAdding(true)} className="cut-btn cut-btn-solid mt-1 inline-flex h-11 items-center gap-2 px-6 text-sm font-bold">
                <Plus className="size-4" aria-hidden /> Add a wallet
              </button>
            }
          >
            Add it and the CoTrader reads its history, learns what it holds, and tells you when your own rules are met.
          </EmptyState>
        </div>
      ) : (
        data !== null && (
          <div className="flex items-center justify-between gap-3">
            <p className="text-sm text-muted-foreground">
              {data.watches.length} of {data.max} wallets
            </p>
            <button type="button" onClick={() => setAdding(true)} disabled={data.watches.length >= data.max} title={data.watches.length >= data.max ? `You can watch up to ${data.max} wallets` : undefined} className="cut-btn cut-btn-solid inline-flex h-10 items-center gap-2 px-5 text-sm font-bold disabled:opacity-50">
              <Plus className="size-4" aria-hidden /> Add a wallet
            </button>
          </div>
        )
      )}

      {data?.watches.map((w) => (
        <WatchCard key={w.id} watch={w} now={now} checking={checking} onCheck={() => void check()} onStop={() => void stop(w.id)} onSaved={() => void load()} />
      ))}

      <AddWalletDialog open={adding} onClose={() => setAdding(false)} ownWallet={me.account.login === null ? me.account.wallet : null} watched={(data?.watches ?? []).map((w) => w.wallet)} onAdded={() => void added()} />
    </div>
  );
}

const RULES_TOTAL = 5;
const rulesOn = (r: Rules) => [r.stopAlertPct, r.giveBackPct, r.dailyTarget, r.dailyMaxLoss].filter((v) => v !== undefined).length + (r.trims && r.trims.length > 0 ? 1 : 0);

/** One watched wallet: who it is and whether it is being read, the numbers that matter, then its positions and its rules on two tabs. */
export function WatchCard({ watch, now, checking, onCheck, onStop, onSaved }: { watch: PublicWatch; now: number; checking: boolean; onCheck: () => void; onStop: () => void; onSaved: () => void }) {
  const [tab, setTab] = useState<"positions" | "rules">("positions");
  const [confirming, setConfirming] = useState(false);
  const [copied, setCopied] = useState(false);
  const first = watch.checkedAt === null;
  const on = rulesOn(watch.rules);
  const fmt = useMoney();
  const coinsValue = watch.view.reduce((sum, p) => sum + (p.value ?? 0), 0);

  function copy() {
    void navigator.clipboard?.writeText(watch.wallet).then(() => {
      setCopied(true);
      setTimeout(() => setCopied(false), 1500);
    });
  }

  const tabClass = (active: boolean) => cn("relative -mb-px inline-flex h-11 items-center gap-2 border-b-2 px-1 text-sm font-bold transition-colors", active ? "border-primary text-foreground" : "border-transparent text-muted-foreground hover:text-foreground");

  return (
    <section aria-label={`Wallet ${shortMint(watch.wallet)}`} className="cut-card flex flex-col gap-6 p-5 sm:p-6">
      <div className="flex flex-wrap items-start justify-between gap-4">
        <div className="flex min-w-0 items-center gap-4">
          <WalletAvatar address={watch.wallet} size={52} />
          <div className="flex min-w-0 flex-col gap-1.5">
            <div className="flex items-center gap-2">
              <h2 className="font-heading text-xl font-bold tracking-tight" title={watch.wallet}>
                {shortMint(watch.wallet)}
              </h2>
              <button type="button" onClick={copy} aria-label="Copy the address" className="grid size-7 place-items-center text-muted-foreground transition-colors hover:text-primary">
                {copied ? <Check className="size-4 text-primary" aria-hidden /> : <Copy className="size-4" aria-hidden />}
              </button>
              <a href={`https://solscan.io/account/${watch.wallet}`} target="_blank" rel="noreferrer" aria-label="Open on Solscan" className="grid size-7 place-items-center text-muted-foreground transition-colors hover:text-primary">
                <ExternalLink className="size-4" aria-hidden />
              </a>
            </div>
            <p className="flex items-center gap-2 text-xs text-muted-foreground">
              {first ? (
                <>
                  <MarkLoader className="size-3.5 text-primary" /> Reading this wallet for the first time. This can take up to a minute.
                </>
              ) : (
                <>
                  <span className="size-2 bg-primary" aria-hidden /> Watching &middot; checked {ago(watch.checkedAt!, now)}
                </>
              )}
            </p>
          </div>
        </div>
        <div className="flex items-center gap-4">
          <button type="button" onClick={onCheck} disabled={checking} className="inline-flex items-center gap-1.5 text-sm font-bold text-foreground underline underline-offset-4 hover:text-primary disabled:opacity-60">
            {checking ? <MarkLoader className="size-4" /> : <RefreshCw className="size-4" aria-hidden />} Check now
          </button>
          <button type="button" onClick={() => setConfirming(true)} className="text-sm font-bold text-destructive underline underline-offset-4 transition-opacity hover:opacity-80">
            Stop watching
          </button>
        </div>
      </div>

      <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
        <StatTile icon={Wallet} label="Wallet balance" value={watch.solBalance === null ? (first ? "…" : "Not read") : fmt(watch.solBalance)} hint={coinsValue > 0 ? `+ ${fmt(coinsValue)} in coins` : undefined} />
        <StatTile icon={Target} label="Today so far" value={first ? "…" : fmt(watch.resultToday)} tone={first || watch.resultToday === 0 ? undefined : watch.resultToday > 0 ? "good" : "bad"} />
        <StatTile icon={Eye} label="Open positions" value={watch.view.length} />
        <StatTile icon={ShieldAlert} label="Rules on" value={`${on} of ${RULES_TOTAL}`} />
      </div>

      <div>
        <div role="tablist" aria-label="Wallet details" className="flex items-center gap-6 border-b border-border">
          <button type="button" role="tab" aria-selected={tab === "positions"} onClick={() => setTab("positions")} className={tabClass(tab === "positions")}>
            Positions <Pill>{watch.view.length}</Pill>
          </button>
          <button type="button" role="tab" aria-selected={tab === "rules"} onClick={() => setTab("rules")} className={tabClass(tab === "rules")}>
            Rules <Pill tone={on > 0 ? "good" : "muted"}>{on}</Pill>
          </button>
        </div>

        {tab === "positions" ? (
          watch.view.length === 0 ? (
            first ? null : (
              <EmptyState icon={Radar} title="Waiting for the next trade">
                When this wallet buys a coin it shows up here, and you are told.
              </EmptyState>
            )
          ) : (
            <PositionRows positions={watch.view.map((p) => ({ ...p, unit: watch.unit }))} now={now} />
          )
        ) : (
          <RulesForm watch={watch} onSaved={onSaved} />
        )}
      </div>

      <Modal open={confirming} onClose={() => setConfirming(false)} title="Stop watching this wallet?">
        <p className="text-sm leading-relaxed text-muted-foreground">
          <span className="font-bold text-foreground" title={watch.wallet}>{shortMint(watch.wallet)}</span> will no longer be followed. Its positions, your rules for it and the alerts it raised are removed. This cannot be undone, but you can add the wallet again later and set its rules afresh. Nothing in the wallet itself changes.
        </p>
        <div className="flex flex-wrap items-center justify-end gap-3 pt-1">
          <button type="button" onClick={() => setConfirming(false)} className="inline-flex h-11 items-center px-3 text-sm font-bold underline underline-offset-4 hover:text-primary">
            Keep watching
          </button>
          <button
            type="button"
            onClick={() => {
              setConfirming(false);
              onStop();
            }}
            className="cut-btn cut-btn-danger inline-flex h-11 items-center px-6 text-sm font-bold"
          >
            Stop watching
          </button>
        </div>
      </Modal>
    </section>
  );
}

const toText = (n: number | undefined) => (n === undefined ? "" : String(n));
const toNumber = (s: string) => (s.trim() === "" ? undefined : Number(s));
const valid = (v: string) => v.trim() !== "" && Number.isFinite(Number(v)) && Number(v) > 0;

/** A number box with its unit joined to the end of it, no gap between them. */
function UnitField({ label, value, onChange, unit, placeholder, disabled = false }: { label: string; value: string; onChange: (v: string) => void; unit: string; placeholder: string; disabled?: boolean }) {
  return (
    <div className={cn("flex h-10 w-36 shrink-0 transition-opacity", disabled && "pointer-events-none opacity-40")}>
      <Input inputMode="decimal" aria-label={label} value={value} onChange={(e) => onChange(e.target.value)} placeholder={placeholder} disabled={disabled} className="h-full min-w-0 flex-1 rounded-none text-right tabular-nums" />
      <span className="grid min-w-12 place-items-center border border-l-0 border-input bg-background/60 px-2 text-xs font-bold text-muted-foreground">{unit}</span>
    </div>
  );
}

/** One rule as a card: what it is and what it does in plain words, an on and off switch, and the number to set. An off rule keeps its number, greyed, so turning it on again brings it back. */
function RuleCard({ icon: Icon, title, text, on, onToggle, children, invalid }: { icon: typeof Target; title: string; text: string; on: boolean; onToggle: (on: boolean) => void; children: React.ReactNode; invalid?: boolean }) {
  return (
    <div className={cn("flex flex-col gap-4 border p-4 transition-colors duration-300", on ? "border-primary/40 bg-primary/5" : "border-border bg-background/40")}>
      <div className="flex items-start justify-between gap-3">
        <div className="flex min-w-0 gap-3">
          <div className={cn("grid size-9 shrink-0 place-items-center border transition-colors duration-300", on ? "border-primary/40 bg-primary/10 text-primary" : "border-border text-muted-foreground")}>
            <Icon className="size-4" strokeWidth={1.75} aria-hidden />
          </div>
          <div className="flex min-w-0 flex-col gap-0.5">
            <h4 className="text-sm font-bold">{title}</h4>
            <p className="text-xs leading-relaxed text-muted-foreground">{text}</p>
          </div>
        </div>
        <Toggle on={on} onChange={onToggle} label={`${title} ${on ? "on" : "off"}`} className="mt-1" />
      </div>
      <div className="flex flex-col gap-1.5">{children}</div>
      {invalid && <p className="-mt-2 text-xs font-bold text-destructive">Enter a number above 0.</p>}
    </div>
  );
}

const Group = ({ title, children }: { title: string; children: React.ReactNode }) => (
  <div className="flex flex-col gap-3">
    <h3 className="text-xs font-bold text-muted-foreground">{title}</h3>
    {children}
  </div>
);

const FieldLine = ({ label, children }: { label: string; children: React.ReactNode }) => (
  <div className="flex items-center gap-3">
    <span className="w-20 shrink-0 text-xs text-muted-foreground">{label}</span>
    {children}
  </div>
);

/** What a switched-on rule starts with, until the person types their own number. */
const STARTS = { stop: "30", giveBack: "40", target: "2", loss: "1" };

/** Your rules. They are yours: the CoTrader tells you when one is met, once, and never sells for you. Each has a switch; saved with the button, and only valid numbers are kept by the server. */
export function RulesForm({ watch, onSaved }: { watch: PublicWatch; onSaved: () => void }) {
  const r = watch.rules;
  const [vals, setVals] = useState({ stop: toText(r.stopAlertPct), giveBack: toText(r.giveBackPct), target: toText(r.dailyTarget), loss: toText(r.dailyMaxLoss) });
  const [on, setOn] = useState({ stop: r.stopAlertPct !== undefined, giveBack: r.giveBackPct !== undefined, target: r.dailyTarget !== undefined, loss: r.dailyMaxLoss !== undefined, trims: Boolean(r.trims && r.trims.length) });
  const [trims, setTrims] = useState<{ at: string; sell: string }[]>(() => (r.trims && r.trims.length ? r.trims.map((t) => ({ at: String(t.atGainPct), sell: String(t.sellPct) })) : []));
  const [saving, setSaving] = useState(false);
  const [saved, setSaved] = useState(false);
  const [dirty, setDirty] = useState(false);
  const touch = () => {
    setSaved(false);
    setDirty(true);
  };
  const setVal = (k: keyof typeof vals) => (v: string) => {
    setVals((x) => ({ ...x, [k]: v }));
    touch();
  };
  const toggle = (k: keyof typeof STARTS) => (next: boolean) => {
    setOn((x) => ({ ...x, [k]: next }));
    if (next && !valid(vals[k])) setVals((x) => ({ ...x, [k]: STARTS[k] }));
    touch();
  };
  const toggleTrims = (next: boolean) => {
    setOn((x) => ({ ...x, trims: next }));
    if (next && trims.length === 0) setTrims([{ at: "100", sell: "50" }]);
    touch();
  };
  const setTrim = (i: number, patch: Partial<{ at: string; sell: string }>) => {
    setTrims((x) => x.map((y, j) => (j === i ? { ...y, ...patch } : y)));
    touch();
  };

  const bad = (k: keyof typeof STARTS) => on[k] && !valid(vals[k]);
  const trimsBad = on.trims && !trims.some((t) => valid(t.at) && valid(t.sell));
  const blocked = bad("stop") || bad("giveBack") || bad("target") || bad("loss") || trimsBad;

  async function save() {
    setSaving(true);
    setSaved(false);
    const rules: Rules = {
      stopAlertPct: on.stop ? toNumber(vals.stop) : undefined,
      giveBackPct: on.giveBack ? toNumber(vals.giveBack) : undefined,
      dailyTarget: on.target ? toNumber(vals.target) : undefined,
      dailyMaxLoss: on.loss ? toNumber(vals.loss) : undefined,
      trims: on.trims ? trims.filter((t) => valid(t.at) && valid(t.sell)).map((t) => ({ atGainPct: Number(t.at), sellPct: Number(t.sell) })) : [],
    };
    try {
      await fetch("/api/watch/rules", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ id: watch.id, rules }) });
      setSaved(true);
      setDirty(false);
      onSaved();
    } finally {
      setSaving(false);
    }
  }

  return (
    <form
      className="flex flex-col gap-6 pt-5"
      onSubmit={(e) => {
        e.preventDefault();
        if (!blocked) void save();
      }}
    >
      <p className="text-sm leading-relaxed text-muted-foreground">These are your rules. The CoTrader tells you when one is met, once. It never sells for you. Switch on the ones you want.</p>

      <Group title="Alerts on each coin">
        <div className="grid gap-3 lg:grid-cols-2">
          <RuleCard icon={TrendingDown} title="Stop alert" text="Tell me when a coin is down this much from what I put in." on={on.stop} onToggle={toggle("stop")} invalid={bad("stop")}>
            <FieldLine label="Down by">
              <UnitField label="Stop alert (%)" value={vals.stop} onChange={setVal("stop")} unit="%" placeholder="30" disabled={!on.stop} />
            </FieldLine>
          </RuleCard>
          <RuleCard icon={ArrowDownRight} title="Give-back alert" text="Tell me when a coin falls this far from its best profit." on={on.giveBack} onToggle={toggle("giveBack")} invalid={bad("giveBack")}>
            <FieldLine label="Falls by">
              <UnitField label="Give-back alert (%)" value={vals.giveBack} onChange={setVal("giveBack")} unit="%" placeholder="40" disabled={!on.giveBack} />
            </FieldLine>
          </RuleCard>
        </div>
      </Group>

      <Group title="Limits for the day">
        <div className="grid gap-3 lg:grid-cols-2">
          <RuleCard icon={Target} title="Daily profit target" text="Tell me when today's result reaches this." on={on.target} onToggle={toggle("target")} invalid={bad("target")}>
            <FieldLine label="Reaches">
              <UnitField label={`Daily profit target (${watch.unit})`} value={vals.target} onChange={setVal("target")} unit={watch.unit} placeholder="2" disabled={!on.target} />
            </FieldLine>
          </RuleCard>
          <RuleCard icon={ShieldAlert} title="Daily loss limit" text="Tell me when today's loss reaches this." on={on.loss} onToggle={toggle("loss")} invalid={bad("loss")}>
            <FieldLine label="Reaches">
              <UnitField label={`Daily loss limit (${watch.unit})`} value={vals.loss} onChange={setVal("loss")} unit={watch.unit} placeholder="1" disabled={!on.loss} />
            </FieldLine>
          </RuleCard>
        </div>
      </Group>

      <Group title="Taking profit">
        <RuleCard icon={Scissors} title="Trim plan" text="Take profit in steps. Tell me when a coin reaches a gain, and how much of it I planned to sell." on={on.trims} onToggle={toggleTrims} invalid={trimsBad}>
          <div className={cn("flex flex-col gap-3 transition-opacity", !on.trims && "pointer-events-none opacity-40")}>
            {trims.length === 0 && <p className="text-xs text-muted-foreground">No levels yet.</p>}
            {trims.map((t, i) => (
              <div key={i} className="flex flex-wrap items-center gap-x-4 gap-y-2 text-sm">
                <div className="flex items-center gap-3">
                  <span className="w-20 shrink-0 text-xs text-muted-foreground">{i === 0 ? "At gain" : "Then at"}</span>
                  <UnitField label="At gain (%)" value={t.at} onChange={(v) => setTrim(i, { at: v })} unit="%" placeholder="100" disabled={!on.trims} />
                </div>
                <div className="flex items-center gap-3">
                  <span className="w-20 shrink-0 text-xs text-muted-foreground sm:w-auto">Sell</span>
                  <UnitField label="Sell (%)" value={t.sell} onChange={(v) => setTrim(i, { sell: v })} unit="%" placeholder="50" disabled={!on.trims} />
                </div>
                <button
                  type="button"
                  aria-label="Remove this level"
                  onClick={() => {
                    setTrims((x) => x.filter((_, j) => j !== i));
                    touch();
                  }}
                  className="ml-auto grid size-8 place-items-center text-muted-foreground transition-colors hover:text-destructive"
                >
                  <X className="size-4" aria-hidden />
                </button>
              </div>
            ))}
            {trims.length < 3 && (
              <button
                type="button"
                onClick={() => {
                  setTrims((x) => [...x, { at: "", sell: "" }]);
                  touch();
                }}
                className="w-fit text-sm font-bold underline underline-offset-4 hover:text-primary"
              >
                {trims.length === 0 ? "Add a level" : "Add another level"}
              </button>
            )}
          </div>
        </RuleCard>
      </Group>

      <div className="flex items-center justify-between gap-4 border-t border-border pt-4">
        <span className={cn("text-sm", saved ? "text-primary" : blocked ? "text-destructive" : "text-muted-foreground")}>{saved ? "Saved" : blocked ? "Fix the numbers marked above" : dirty ? "You have unsaved changes" : "Nothing changed"}</span>
        <button type="submit" disabled={saving || !dirty || blocked} className="cut-btn cut-btn-solid inline-flex h-10 items-center gap-2 px-6 text-sm font-bold disabled:opacity-50">
          {saving && <MarkLoader className="size-4" />}
          Save rules
        </button>
      </div>
    </form>
  );
}
