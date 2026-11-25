"use client";

import { useCallback, useEffect, useState } from "react";
import { ConnectButton } from "@/components/ConnectButton";
import { MarkLoader } from "@/components/MarkLoader";
import { Input } from "@/components/ui/input";
import { useMe } from "@/components/useMe";
import { useWallets } from "@/components/useWallets";
import { ago } from "@/lib/ago.ts";
import { money, type Rules } from "@/lib/cotrader/rules.ts";
import { shortMint } from "@/lib/format.ts";
import { WalletCancelled, type WalletOption } from "@/lib/wallet/standard.ts";
import { RefreshCw, Wallet } from "lucide-react";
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
 * The co-trader's watch page: pick a wallet to watch, set your own rules, and see the positions it found and the alerts the rules have raised. The page checks the
 * wallet when it opens and every minute while it stays open (a check reads only what is new); the scheduler and Helius webhooks check it when the page is closed, and
 * alerts reach the person as push notifications.
 */
export function WatchPanel() {
  const me = useMe();
  const [data, setData] = useState<Data | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [checking, setChecking] = useState(false);
  const [adding, setAdding] = useState(false);
  const { wallets, refresh: findWallets } = useWallets();
  const [choosing, setChoosing] = useState(false);
  const [now, setNow] = useState(() => Math.floor(Date.now() / 1000));

  const load = useCallback(async () => {
    try {
      const res = await fetch("/api/watch", { cache: "no-store" });
      if (!res.ok) return;
      const next = (await res.json()) as Data;
      setData(next);
      setNow(Math.floor(Date.now() / 1000));
    } catch {
      /* the next check tries again */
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

  /** Starts watching: the account's own wallet (already proven at sign-in) when no proof is given, or the wallet that signed `proof`. */
  async function add(proof?: { message: string; signature: string }) {
    setAdding(true);
    setError(null);
    try {
      const res = await fetch("/api/watch", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify(proof ?? {}) });
      const j = (await res.json().catch(() => null)) as { error?: unknown } | null;
      if (!res.ok) setError(typeof j?.error === "string" ? j.error : "Couldn't start watching.");
      else {
        await load();
        void check();
      }
    } finally {
      setAdding(false);
    }
  }

  /** Connects a wallet, has it sign a message made for watching (it sends no transaction and costs nothing), and watches the wallet that signed. */
  async function proveAndWatch(w: WalletOption) {
    setChoosing(false);
    setError(null);
    setAdding(true);
    try {
      let message = "";
      const { signature } = await w.signIn(async (address) => {
        const res = await fetch("/api/auth/challenge", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ address, purpose: "watch" }) });
        const j = (await res.json().catch(() => null)) as { message?: unknown; error?: unknown } | null;
        if (!res.ok || typeof j?.message !== "string") throw new Error(typeof j?.error === "string" ? j.error : "Couldn't start that.");
        message = j.message;
        return message;
      });
      setAdding(false);
      await add({ message, signature });
    } catch (e) {
      setAdding(false);
      setError(e instanceof WalletCancelled ? "Cancelled. Nothing was signed." : e instanceof Error ? e.message : "Couldn't connect the wallet.");
    }
  }

  function connectWallet() {
    findWallets();
    setError(null);
    if (wallets.length === 0) setError("No Solana wallet found in this browser. Install Phantom, Solflare or Backpack, or open this page in your wallet's own browser.");
    else if (wallets.length === 1) void proveAndWatch(wallets[0]);
    else setChoosing((c) => !c);
  }

  async function stop(id: string) {
    await fetch("/api/watch/remove", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ id }) });
    await load();
  }

  if (me === undefined) return <p className="animate-pulse text-sm text-muted-foreground">Loading&hellip;</p>;
  if (me === null) {
    return (
      <section className="flex max-w-xl flex-col gap-4 border border-border bg-secondary p-5 sm:p-6" aria-label="Sign in">
        <h2 className="text-lg font-bold">Connect your wallet to start</h2>
        <p className="text-sm leading-relaxed text-muted-foreground">The co-trader watches a wallet for you. Connect yours first, so your wallets and rules are kept for you.</p>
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

      {/* Start watching a wallet. Every wallet needs proof: the account's own wallet was proven when it signed in with it; any other wallet has to sign a message. Someone who
          signed in with email or Google has only an empty wallet made for them, so they are asked to connect the wallet they actually trade with. */}
      {(data === null || data.watches.length < data.max) && (
        <section aria-label="Watch a wallet" className="flex flex-col gap-4 border border-border bg-secondary p-5 sm:p-6">
          <div className="flex flex-col gap-1">
            <h2 className="text-lg font-bold">{data && data.watches.length > 0 ? "Watch another wallet" : me.account.login === null ? "Watch a wallet" : "Which wallet do you trade with?"}</h2>
            <p className="text-sm leading-relaxed text-muted-foreground">Connect it and sign a short message to show it is yours. That sends no transaction and costs nothing, and the co-trader only ever reads the wallet&rsquo;s history.</p>
          </div>
          <div className="flex flex-wrap items-center gap-3">
            {me.account.login === null && (
              <button type="button" onClick={() => void add()} disabled={adding || (data?.watches ?? []).some((w) => w.wallet === me.account.wallet)} className="cut-btn cut-btn-solid inline-flex h-11 items-center gap-2 px-6 text-sm font-bold disabled:opacity-50">
                {adding ? <MarkLoader className="size-4" /> : null} Watch my wallet ({shortMint(me.account.wallet)})
              </button>
            )}
            <button type="button" onClick={connectWallet} disabled={adding} aria-expanded={wallets.length > 1 ? choosing : undefined} className={cn("cut-btn inline-flex h-11 items-center gap-2 px-6 text-sm font-bold disabled:opacity-50", me.account.login !== null && "cut-btn-solid")}>
              {adding ? <MarkLoader className="size-4" /> : <Wallet className="size-4" aria-hidden />}
              {me.account.login === null ? "Connect another wallet" : "Connect your wallet and sign"}
            </button>
          </div>
          {choosing && (
            <div role="group" aria-label="Choose a wallet" className="flex w-fit min-w-52 flex-col gap-1 border border-border bg-popover p-2">
              {wallets.map((w) => (
                <button key={w.id} type="button" onClick={() => void proveAndWatch(w)} className="flex h-9 items-center gap-2 px-2 text-left text-sm font-bold transition-colors hover:bg-muted hover:text-primary">
                  {w.icon ? (
                    // eslint-disable-next-line @next/next/no-img-element -- the wallet's own small icon, a data address, nothing for the image optimiser to do
                    <img src={w.icon} alt="" className="size-5 shrink-0" />
                  ) : (
                    <Wallet className="size-4 shrink-0" aria-hidden />
                  )}
                  {w.label}
                </button>
              ))}
            </div>
          )}
        </section>
      )}

      {data?.watches.map((w) => (
        <WatchCard key={w.id} watch={w} now={now} checking={checking} onCheck={() => void check()} onStop={() => void stop(w.id)} onSaved={() => void load()} />
      ))}

    </div>
  );
}

function WatchCard({ watch, now, checking, onCheck, onStop, onSaved }: { watch: PublicWatch; now: number; checking: boolean; onCheck: () => void; onStop: () => void; onSaved: () => void }) {
  const first = watch.checkedAt === null;
  return (
    <section aria-label={`Wallet ${shortMint(watch.wallet)}`} className="flex flex-col gap-5 border border-border bg-background/80 p-5 backdrop-blur-xl sm:p-6">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex flex-col gap-0.5">
          <h2 className="text-lg font-bold" title={watch.wallet}>
            {shortMint(watch.wallet)}
          </h2>
          <p className="text-xs text-muted-foreground">
            {first ? "Reading the wallet for the first time. This can take up to a minute." : `Checked ${ago(watch.checkedAt!, now)}`}
            {!first && <span> &middot; Today so far: <span className={cn("font-bold", watch.resultToday > 0 ? "text-primary" : watch.resultToday < 0 ? "text-destructive" : "text-foreground")}>{money(watch.resultToday, watch.unit)}</span></span>}
          </p>
        </div>
        <div className="flex items-center gap-4">
          <button type="button" onClick={onCheck} disabled={checking} className="inline-flex items-center gap-1.5 text-sm font-bold text-foreground underline underline-offset-4 hover:text-primary disabled:opacity-60">
            {checking ? <MarkLoader className="size-4" /> : <RefreshCw className="size-4" aria-hidden />} Check now
          </button>
          <button type="button" onClick={onStop} className="text-sm text-muted-foreground underline underline-offset-4 hover:text-foreground">
            Stop watching
          </button>
        </div>
      </div>

      {/* The positions found. */}
      {watch.view.length === 0 ? (
        <p className="text-sm text-muted-foreground">{first ? "" : "No open positions worth watching right now. When this wallet buys a coin, it shows up here and you are told."}</p>
      ) : (
        <div className="overflow-x-auto">
          <table className="w-full min-w-[480px] text-sm">
            <thead>
              <tr className="border-b border-border text-left text-muted-foreground">
                <th className="py-2 pr-3 font-normal">Coin</th>
                <th className="py-2 pr-3 text-right font-normal">Put in</th>
                <th className="py-2 pr-3 text-right font-normal">Worth now</th>
                <th className="py-2 pr-3 text-right font-normal">Gain</th>
                <th className="py-2 text-right font-normal">Opened</th>
              </tr>
            </thead>
            <tbody>
              {watch.view.map((p) => (
                <tr key={p.mint} className="border-b border-border/60 last:border-b-0">
                  <td className="py-2.5 pr-3 font-bold">
                    <a href={`https://solscan.io/token/${p.mint}`} target="_blank" rel="noreferrer" className="underline-offset-4 hover:text-primary hover:underline" title={p.mint}>
                      {shortMint(p.mint)}
                    </a>
                  </td>
                  <td className="py-2.5 pr-3 text-right tabular-nums">{p.free ? <span className="text-muted-foreground">Free</span> : money(p.cost, watch.unit)}</td>
                  <td className="py-2.5 pr-3 text-right tabular-nums">{p.value === null ? <span className="text-muted-foreground">No price</span> : money(p.value, watch.unit)}</td>
                  <td className={cn("py-2.5 pr-3 text-right font-bold tabular-nums", p.gainPct === null ? "text-muted-foreground" : p.gainPct >= 0 ? "text-primary" : "text-destructive")}>{p.gainPct === null ? "" : `${p.gainPct >= 0 ? "+" : "-"}${Math.abs(p.gainPct).toFixed(0)}%`}</td>
                  <td className="py-2.5 text-right text-muted-foreground tabular-nums">{ago(p.openedAt, now)}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}

      <RulesForm watch={watch} onSaved={onSaved} />
    </section>
  );
}

const toText = (n: number | undefined) => (n === undefined ? "" : String(n));
const toNumber = (s: string) => (s.trim() === "" ? undefined : Number(s));

/** Your rules, as boxes: a blank box is a rule you do not use. Saved with the button; only valid numbers are kept by the server. */
function RulesForm({ watch, onSaved }: { watch: PublicWatch; onSaved: () => void }) {
  const r = watch.rules;
  const [stop, setStop] = useState(toText(r.stopAlertPct));
  const [giveBack, setGiveBack] = useState(toText(r.giveBackPct));
  const [target, setTarget] = useState(toText(r.dailyTarget));
  const [loss, setLoss] = useState(toText(r.dailyMaxLoss));
  const [trims, setTrims] = useState<{ at: string; sell: string }[]>(() => (r.trims && r.trims.length ? r.trims.map((t) => ({ at: String(t.atGainPct), sell: String(t.sellPct) })) : [{ at: "", sell: "" }]));
  const [saving, setSaving] = useState(false);
  const [saved, setSaved] = useState(false);

  async function save() {
    setSaving(true);
    setSaved(false);
    const rules: Rules = {
      stopAlertPct: toNumber(stop),
      giveBackPct: toNumber(giveBack),
      dailyTarget: toNumber(target),
      dailyMaxLoss: toNumber(loss),
      trims: trims.filter((t) => t.at.trim() && t.sell.trim()).map((t) => ({ atGainPct: Number(t.at), sellPct: Number(t.sell) })),
    };
    try {
      await fetch("/api/watch/rules", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ id: watch.id, rules }) });
      setSaved(true);
      onSaved();
    } finally {
      setSaving(false);
    }
  }

  const field = "h-10 w-full rounded-none text-sm";
  const label = "flex flex-col gap-1.5 text-sm";
  return (
    <form
      className="flex flex-col gap-4 border-t border-border pt-5"
      onSubmit={(e) => {
        e.preventDefault();
        void save();
      }}
    >
      <div className="flex flex-col gap-1">
        <h3 className="text-base font-bold">Your rules</h3>
        <p className="text-xs leading-relaxed text-muted-foreground">These are yours. The co-trader tells you when one is met, once. It never sells for you. Leave a box empty to not use that rule.</p>
      </div>
      <div className="grid gap-4 sm:grid-cols-2">
        <label className={label}>
          <span className="text-muted-foreground">Alert me when a coin is down (%)</span>
          <Input inputMode="decimal" value={stop} onChange={(e) => { setStop(e.target.value); setSaved(false); }} placeholder="30" className={field} />
        </label>
        <label className={label}>
          <span className="text-muted-foreground">Alert me when a coin gives back this much of its best profit (%)</span>
          <Input inputMode="decimal" value={giveBack} onChange={(e) => { setGiveBack(e.target.value); setSaved(false); }} placeholder="40" className={field} />
        </label>
        <label className={label}>
          <span className="text-muted-foreground">Daily profit target ({watch.unit})</span>
          <Input inputMode="decimal" value={target} onChange={(e) => { setTarget(e.target.value); setSaved(false); }} placeholder="2" className={field} />
        </label>
        <label className={label}>
          <span className="text-muted-foreground">Daily loss limit ({watch.unit})</span>
          <Input inputMode="decimal" value={loss} onChange={(e) => { setLoss(e.target.value); setSaved(false); }} placeholder="1" className={field} />
        </label>
      </div>
      <div className="flex flex-col gap-2">
        <span className="text-sm text-muted-foreground">Trim levels: at this gain (%), I plan to sell this share (%)</span>
        {trims.map((t, i) => (
          <div key={i} className="grid max-w-md grid-cols-2 gap-3">
            <Input inputMode="decimal" aria-label="At gain (%)" value={t.at} onChange={(e) => { setTrims((x) => x.map((y, j) => (j === i ? { ...y, at: e.target.value } : y))); setSaved(false); }} placeholder="100" className={field} />
            <Input inputMode="decimal" aria-label="Sell (%)" value={t.sell} onChange={(e) => { setTrims((x) => x.map((y, j) => (j === i ? { ...y, sell: e.target.value } : y))); setSaved(false); }} placeholder="50" className={field} />
          </div>
        ))}
        {trims.length < 3 && (
          <button type="button" onClick={() => setTrims((x) => [...x, { at: "", sell: "" }])} className="w-fit text-sm font-bold text-foreground underline underline-offset-4 hover:text-primary">
            Add a level
          </button>
        )}
      </div>
      <div className="flex items-center gap-4">
        <button type="submit" disabled={saving} className="cut-btn inline-flex h-10 items-center px-5 text-sm font-bold disabled:opacity-60">
          {saving ? "Saving" : "Save rules"}
        </button>
        {saved && <span className="text-sm text-primary">Saved</span>}
      </div>
    </form>
  );
}
