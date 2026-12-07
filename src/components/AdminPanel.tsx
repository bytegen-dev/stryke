"use client";

import { Database, KeyRound, LogOut } from "lucide-react";
import { useCallback, useEffect, useRef, useState } from "react";
import { Pill, Section } from "@/components/kit/kit";
import { MarkLoader } from "@/components/MarkLoader";
import { useSigningWallet } from "@/components/SigningWalletProvider";
import { Input } from "@/components/ui/input";
import { Skeleton } from "@/components/ui/skeleton";
import type { SettingStatus } from "@/lib/server/appSettings.ts";
import { toBase64, watchWallets, WalletCancelled, type WalletOption } from "@/lib/wallet/standard.ts";

type Status = { configured: boolean; signedIn: boolean; step?: "password" | "wallet" | "done" };

const SOURCE: Record<SettingStatus["source"], { label: string; tone: "good" | "muted" | "bad" }> = {
  admin: { label: "Set here", tone: "good" },
  environment: { label: "From the environment", tone: "muted" },
  none: { label: "Not set", tone: "bad" },
};

/** Downloads the backup. It is fetched first so a problem is told in words (signed out, no database, a failed copy) instead of ending as a failed download. */
function BackupButton() {
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  async function download() {
    setBusy(true);
    setError(null);
    try {
      const res = await fetch("/api/admin/backup", { cache: "no-store" });
      if (!res.ok) {
        const j = (await res.json().catch(() => null)) as { error?: string } | null;
        throw new Error(res.status === 401 ? "You're signed out. Sign in again and retry." : (j?.error ?? "The copy didn't finish. Try again."));
      }
      const blob = await res.blob();
      const url = URL.createObjectURL(blob);
      const a = document.createElement("a");
      a.href = url;
      a.download = /filename="([^"]+)"/.exec(res.headers.get("content-disposition") ?? "")?.[1] ?? "stryke-backup.json";
      a.click();
      setTimeout(() => URL.revokeObjectURL(url), 10_000);
    } catch (e) {
      setError(e instanceof Error ? e.message : "The copy didn't finish. Try again.");
    } finally {
      setBusy(false);
    }
  }
  return (
    <div className="flex flex-col gap-2">
      <button type="button" onClick={() => void download()} disabled={busy} className="cut-btn inline-flex h-10 w-fit items-center justify-center gap-2 px-5 text-sm font-bold disabled:opacity-50">
        {busy && <MarkLoader className="size-4" />} Download backup
      </button>
      {error && <p role="alert" className="text-sm font-bold text-destructive">{error}</p>}
    </div>
  );
}

type TableInfo = { name: string; rows: number };
type TablePage = { table: string; columns: string[]; hidden: string[]; rows: unknown[][]; total: number; page: number; pageSize: number };

/** The database, read only: the tables with their row counts, and one table's rows a page at a time. Sealed keys show as hidden. */
function DatabaseViewer() {
  const [tables, setTables] = useState<TableInfo[] | null>(null);
  const [open, setOpen] = useState<TablePage | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const get = useCallback(async <T,>(qs: string): Promise<T | null> => {
    setBusy(true);
    setError(null);
    try {
      const res = await fetch(`/api/admin/db${qs}`, { cache: "no-store" });
      const j = (await res.json().catch(() => null)) as (T & { error?: string }) | null;
      if (!res.ok || !j) throw new Error(res.status === 401 ? "You're signed out. Sign in again." : (j?.error ?? "That didn't work. Try again."));
      return j;
    } catch (e) {
      setError(e instanceof Error ? e.message : "That didn't work. Try again.");
      return null;
    } finally {
      setBusy(false);
    }
  }, []);

  useEffect(() => {
    let alive = true;
    fetch("/api/admin/db", { cache: "no-store" })
      .then(async (res) => ({ ok: res.ok, status: res.status, j: (await res.json().catch(() => null)) as { tables?: TableInfo[]; error?: string } | null }))
      .then(({ ok, status, j }) => {
        if (!alive) return;
        if (ok && j?.tables) setTables(j.tables);
        else setError(status === 401 ? "You're signed out. Sign in again." : (j?.error ?? "That didn't work. Try again."));
      })
      .catch(() => alive && setError("That didn't work. Try again."));
    return () => {
      alive = false;
    };
  }, []);

  const show = async (table: string, page = 0) => {
    const j = await get<TablePage>(`?table=${encodeURIComponent(table)}&page=${page}`);
    if (j) setOpen(j);
  };

  const pages = open ? Math.max(1, Math.ceil(open.total / open.pageSize)) : 1;
  return (
    <div className="flex flex-col gap-3 px-4 py-4">
      {error && <p role="alert" className="text-sm font-bold text-destructive">{error}</p>}
      {!tables ? (
        !error && <Skeleton className="h-24 w-full" />
      ) : (
        <div className="flex flex-wrap gap-2">
          {tables.map((t) => (
            <button key={t.name} type="button" onClick={() => void show(t.name)} aria-pressed={open?.table === t.name} className={`inline-flex h-9 items-center gap-2 border px-3 text-sm transition-colors hover:border-primary/50 ${open?.table === t.name ? "border-primary text-primary" : "border-border"}`}>
              {t.name} <span className="text-xs text-muted-foreground">{t.rows.toLocaleString("en")}</span>
            </button>
          ))}
        </div>
      )}
      {open && (
        <div className={`flex flex-col gap-2 ${busy ? "opacity-60" : ""}`}>
          <div className="max-h-96 overflow-auto border border-border">
            <table className="w-full min-w-max border-collapse text-left text-xs">
              <thead className="sticky top-0 bg-secondary">
                <tr>
                  {open.columns.map((c) => (
                    <th key={c} className="border-b border-border px-3 py-2 font-bold">{c}</th>
                  ))}
                </tr>
              </thead>
              <tbody>
                {open.rows.length === 0 && (
                  <tr>
                    <td colSpan={Math.max(1, open.columns.length)} className="px-3 py-3 text-muted-foreground">No rows.</td>
                  </tr>
                )}
                {open.rows.map((r, i) => (
                  <tr key={i} className="border-b border-border/60 last:border-b-0">
                    {r.map((v, j) => (
                      <td key={j} className="max-w-xs px-3 py-2 align-top break-words">
                        {open.hidden.includes(open.columns[j]) ? <span className="text-muted-foreground">hidden</span> : v === null ? <span className="text-muted-foreground">null</span> : String(v)}
                      </td>
                    ))}
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
          <div className="flex items-center justify-between gap-3 text-xs text-muted-foreground">
            <span>{open.total.toLocaleString("en")} rows, page {open.page + 1} of {pages}</span>
            <span className="flex gap-3">
              <button type="button" disabled={busy || open.page === 0} onClick={() => void show(open.table, open.page - 1)} className="font-bold text-primary underline-offset-4 hover:underline disabled:opacity-40 disabled:no-underline">Previous</button>
              <button type="button" disabled={busy || open.page + 1 >= pages} onClick={() => void show(open.table, open.page + 1)} className="font-bold text-primary underline-offset-4 hover:underline disabled:opacity-40 disabled:no-underline">Next</button>
            </span>
          </div>
        </div>
      )}
    </div>
  );
}

/** The second step of signing in: the admin wallet signs a short message (it sends nothing and costs nothing). Any wallet is asked; only the admin wallet's signature is let in. */
function WalletStep({ onDone, onBack }: { onDone: () => void; onBack: () => void }) {
  const [wallets, setWallets] = useState<WalletOption[]>([]);
  const [busy, setBusy] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const { replayAddress, signerFor } = useSigningWallet();

  useEffect(() => {
    const w = watchWallets(window, (list) => setWallets((prev) => (prev.length === list.length && prev.every((x, i) => x.id === list[i].id) ? prev : list)));
    const timers = [600, 2000].map((ms) => setTimeout(w.refresh, ms));
    return () => {
      timers.forEach(clearTimeout);
      w.stop();
    };
  }, []);

  async function challengeFor(address: string): Promise<string> {
    const res = await fetch("/api/admin/challenge", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ address }) });
    const j = (await res.json().catch(() => null)) as { message?: string; error?: string } | null;
    if (!res.ok || !j?.message) throw new Error(j?.error ?? "That didn't work. Try again.");
    return j.message;
  }

  async function finish(message: string, signature: string) {
    const res = await fetch("/api/admin/session", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ message, signature }) });
    const j = (await res.json().catch(() => null)) as { error?: string } | null;
    if (!res.ok) throw new Error(j?.error ?? "That didn't work. Try again.");
    onDone();
  }

  async function run(label: string, sign: () => Promise<{ message: string; signature: string }>) {
    setBusy(label);
    setError(null);
    try {
      const { message, signature } = await sign();
      await finish(message, signature);
    } catch (e) {
      setError(e instanceof WalletCancelled ? "You closed the wallet. Try again when you're ready." : e instanceof Error ? e.message : "That didn't work. Try again.");
    } finally {
      setBusy(null);
    }
  }

  const stryke = replayAddress ? signerFor(replayAddress) : null;
  const choice = "inline-flex h-11 items-center justify-center gap-2 border border-border px-4 text-sm font-bold transition-colors hover:border-primary/50 disabled:opacity-50";
  return (
    <section aria-label="Sign in with the admin wallet" className="cut-card flex flex-col gap-4 p-5 sm:p-6">
      <div className="flex flex-col gap-1">
        <h2 className="text-sm font-bold">Sign with the admin wallet</h2>
        <p className="text-xs leading-relaxed text-muted-foreground">The password is right. Now the admin wallet signs a short message. It sends nothing and costs nothing.</p>
      </div>
      <div className="flex flex-col gap-2">
        {wallets.map((w) => (
          <button
            key={w.id}
            type="button"
            disabled={busy !== null}
            onClick={() =>
              void run(w.label, async () => {
                let message = "";
                const { signature } = await w.signIn(async (address) => (message = await challengeFor(address)));
                return { message, signature };
              })
            }
            className={choice}
          >
            {busy === w.label && <MarkLoader className="size-4" />}
            {w.icon && <img src={w.icon} alt="" width={20} height={20} className="size-5" />} {w.label}
          </button>
        ))}
        {stryke?.signMessage && replayAddress && (
          <button
            type="button"
            disabled={busy !== null}
            onClick={() =>
              void run("Stryke wallet", async () => {
                const message = await challengeFor(replayAddress);
                return { message, signature: toBase64(await stryke.signMessage!(new TextEncoder().encode(message))) };
              })
            }
            className={choice}
          >
            {busy === "Stryke wallet" && <MarkLoader className="size-4" />} Use my Stryke wallet
          </button>
        )}
        {wallets.length === 0 && !stryke && <p className="text-sm text-muted-foreground">No wallet found in this browser. Open your wallet extension, or sign in to Stryke with the admin wallet in this browser, then try again.</p>}
      </div>
      {error && <p role="alert" className="border border-destructive/50 bg-destructive/10 px-3 py-2 text-sm font-bold">{error}</p>}
      <button type="button" onClick={onBack} className="w-fit text-sm font-bold text-primary underline-offset-4 hover:underline">Start again</button>
    </section>
  );
}

const TURNSTILE_SITE_KEY = process.env.NEXT_PUBLIC_TURNSTILE_SITE_KEY ?? "";
let turnstileScript: Promise<void> | null = null;
function loadTurnstile(): Promise<void> {
  if (window.turnstile) return Promise.resolve();
  turnstileScript ??= new Promise<void>((resolve, reject) => {
    const el = document.createElement("script");
    el.src = "https://challenges.cloudflare.com/turnstile/v0/api.js?render=explicit";
    el.async = true;
    el.onload = () => resolve();
    el.onerror = () => {
      turnstileScript = null;
      reject(new Error("The check couldn't load."));
    };
    document.head.appendChild(el);
  });
  return turnstileScript;
}

/** Cloudflare's "I am not a robot" box. It tells `onToken` the pass, or null when the pass has run out; `resetKey` changes to ask for a fresh one. Not shown where there is no site key. */
function TurnstileBox({ onToken, resetKey }: { onToken: (token: string | null) => void; resetKey: number }) {
  const host = useRef<HTMLDivElement>(null);
  const [failed, setFailed] = useState(false);
  useEffect(() => {
    if (!TURNSTILE_SITE_KEY || !host.current) return;
    let id: string | undefined;
    let alive = true;
    loadTurnstile()
      .then(() => {
        if (!alive || !host.current || !window.turnstile) return;
        id = window.turnstile.render(host.current, { sitekey: TURNSTILE_SITE_KEY, theme: "dark", callback: (t: string) => onToken(t), "expired-callback": () => onToken(null), "error-callback": () => onToken(null) }) ?? undefined;
      })
      .catch(() => alive && setFailed(true));
    return () => {
      alive = false;
      if (id) window.turnstile?.remove(id);
      onToken(null);
    };
  }, [onToken, resetKey]);
  if (!TURNSTILE_SITE_KEY) return null;
  return (
    <div className="flex flex-col gap-2">
      <div ref={host} />
      {failed && <p role="alert" className="text-sm font-bold text-destructive">The check couldn&apos;t load. Reload the page and try again.</p>}
    </div>
  );
}

/** One setting: what it is, where its value comes from, and a way to change it or go back to the environment's. */
function SettingRow({ s, canSave, onChanged }: { s: SettingStatus; canSave: boolean; onChanged: (settings: SettingStatus[]) => void }) {
  const [value, setValue] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [saved, setSaved] = useState(false);

  async function call(method: "PUT" | "DELETE") {
    setBusy(true);
    setError(null);
    setSaved(false);
    try {
      const res = await fetch("/api/admin/settings", { method, headers: { "content-type": "application/json" }, body: JSON.stringify(method === "PUT" ? { name: s.name, value } : { name: s.name }) });
      const j = (await res.json().catch(() => ({}))) as { settings?: SettingStatus[]; error?: string };
      if (!res.ok || !j.settings) throw new Error(j.error ?? "That didn't work. Try again.");
      setValue("");
      setSaved(method === "PUT");
      onChanged(j.settings);
    } catch (e) {
      setError(e instanceof Error ? e.message : "That didn't work. Try again.");
    } finally {
      setBusy(false);
    }
  }

  const source = SOURCE[s.source];
  return (
    <form
      className="flex flex-col gap-3 border-b border-border/60 px-4 py-4 last:border-b-0"
      onSubmit={(e) => {
        e.preventDefault();
        if (value.trim()) void call("PUT");
      }}
    >
      <div className="flex flex-wrap items-center gap-x-3 gap-y-1">
        <h3 className="text-sm font-bold">{s.label}</h3>
        <Pill tone={source.tone}>{source.label}</Pill>
        {s.preview && <span className="break-all text-xs text-muted-foreground">{s.preview}</span>}
      </div>
      <p className="text-xs leading-relaxed text-muted-foreground">
        {s.help} <span className="whitespace-nowrap">({s.name})</span>
      </p>
      {/* The box and its button are one piece, side by side at every width, with no gap and square corners. */}
      <div className="flex w-full">
        <Input
          value={value}
          onChange={(e) => setValue(e.target.value)}
          onKeyDown={(e) => {
            // Tab on an empty box takes the default shown in it, so only the key has to be typed.
            if (e.key === "Tab" && !e.shiftKey && !value && s.placeholder && !s.secret) {
              e.preventDefault();
              setValue(s.placeholder);
            }
          }}
          type={s.secret ? "password" : "text"}
          autoComplete="off"
          spellCheck={false}
          placeholder={s.secret ? (s.source === "none" ? "Paste the key" : "Paste a new key to replace it") : (s.placeholder ?? "")}
          aria-label={s.label}
          disabled={!canSave || busy}
          className="h-11 min-w-0 flex-1 rounded-none border-r-0 px-3 text-sm"
        />
        <button type="submit" disabled={!canSave || busy || !value.trim()} className="inline-flex h-11 shrink-0 items-center justify-center gap-2 border border-primary bg-primary px-5 text-sm font-bold text-primary-foreground transition-opacity disabled:opacity-50">
          {busy && <MarkLoader className="size-4" />} Save
        </button>
      </div>
      {!s.secret && !value && s.placeholder && <p className="-mt-1 text-xs text-muted-foreground">Press Tab to fill in the default.</p>}
      {s.source === "admin" && (
        <button type="button" onClick={() => void call("DELETE")} disabled={busy} className="w-fit text-sm text-muted-foreground underline underline-offset-4 transition-colors hover:text-foreground disabled:opacity-50">
          Remove and use the environment&apos;s value
        </button>
      )}
      {saved && <p role="status" className="text-xs font-bold text-primary">Saved. It is used within a few seconds.</p>}
      {error && <p role="alert" className="border border-destructive/50 bg-destructive/10 px-3 py-2 text-sm font-bold">{error}</p>}
    </form>
  );
}

/** The admin screen: a password, and then the keys and settings the whole app uses. */
export function AdminPanel() {
  const [status, setStatus] = useState<Status | null>(null);
  const [settings, setSettings] = useState<SettingStatus[] | null>(null);
  const [canSave, setCanSave] = useState(true);
  const [password, setPassword] = useState("");
  const [turnstile, setTurnstile] = useState<string | null>(null);
  const [turnstileRun, setTurnstileRun] = useState(0);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const loadSettings = useCallback(async () => {
    const res = await fetch("/api/admin/settings", { cache: "no-store" });
    if (res.status === 401) {
      setStatus((s) => (s ? { ...s, signedIn: false } : s));
      return;
    }
    const j = (await res.json().catch(() => null)) as { settings?: SettingStatus[]; canSave?: boolean } | null;
    if (j?.settings) {
      setSettings(j.settings);
      setCanSave(j.canSave !== false);
    }
  }, []);

  useEffect(() => {
    let alive = true;
    fetch("/api/admin/session", { cache: "no-store" })
      .then((r) => r.json() as Promise<Status>)
      .then((s) => {
        if (!alive) return;
        setStatus(s);
        if (s.signedIn) void loadSettings();
      })
      .catch(() => alive && setStatus({ configured: false, signedIn: false }));
    return () => {
      alive = false;
    };
  }, [loadSettings]);

  async function signIn() {
    setBusy(true);
    setError(null);
    try {
      const res = await fetch("/api/admin/session", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ password, turnstile }) });
      const j = (await res.json().catch(() => ({}))) as { error?: string };
      if (!res.ok) throw new Error(j.error ?? "That didn't work. Try again.");
      setPassword("");
      setStatus({ configured: true, signedIn: false, step: "wallet" });
    } catch (e) {
      setError(e instanceof Error ? e.message : "That didn't work. Try again.");
      // A pass works once, so a new one is asked for.
      setTurnstileRun((n) => n + 1);
    } finally {
      setBusy(false);
    }
  }

  async function signOut() {
    await fetch("/api/admin/session", { method: "DELETE" }).catch(() => undefined);
    setSettings(null);
    setStatus({ configured: true, signedIn: false, step: "password" });
  }

  if (!status) {
    return (
      <div role="status" aria-label="Loading" className="flex flex-col gap-3 border border-border bg-secondary p-5">
        <Skeleton className="h-5 w-40" />
        <Skeleton className="h-11 w-full" />
      </div>
    );
  }
  if (!status.configured) {
    return (
      <section aria-label="Not set up" className="flex flex-col gap-2 border border-border bg-secondary p-5 text-sm leading-relaxed">
        <h2 className="text-base font-bold">The admin page isn&apos;t set up</h2>
        <p className="text-muted-foreground">Set ADMIN_PASSWORD (12 or more characters) and ADMIN_WALLET (the admin&apos;s Solana address) in the environment and deploy again.</p>
      </section>
    );
  }
  if (!status.signedIn && status.step === "wallet") {
    return (
      <WalletStep
        onDone={() => {
          setStatus({ configured: true, signedIn: true, step: "done" });
          void loadSettings();
        }}
        onBack={() => void signOut()}
      />
    );
  }
  if (!status.signedIn) {
    return (
      <form
        aria-label="Sign in"
        className="cut-card flex flex-col gap-4 p-5 sm:p-6"
        onSubmit={(e) => {
          e.preventDefault();
          if (password && (turnstile || !TURNSTILE_SITE_KEY)) void signIn();
        }}
      >
        <label className="flex flex-col gap-2">
          <span className="text-sm font-bold">Admin password</span>
          <span className="flex w-full">
            <Input value={password} onChange={(e) => setPassword(e.target.value)} type="password" autoComplete="current-password" autoFocus className="h-11 min-w-0 flex-1 rounded-none border-r-0 px-3 text-sm" />
            <button type="submit" disabled={busy || !password || (!turnstile && Boolean(TURNSTILE_SITE_KEY))} className="inline-flex h-11 shrink-0 items-center justify-center gap-2 border border-primary bg-primary px-5 text-sm font-bold text-primary-foreground transition-opacity disabled:opacity-50">
              {busy && <MarkLoader className="size-4" />} Continue
            </button>
          </span>
        </label>
        <TurnstileBox onToken={setTurnstile} resetKey={turnstileRun} />
        {error && <p role="alert" className="border border-destructive/50 bg-destructive/10 px-3 py-2 text-sm font-bold">{error}</p>}
      </form>
    );
  }
  return (
    <div className="flex flex-col gap-6">
      {!canSave && (
        <p role="alert" className="border border-destructive/50 bg-destructive/10 px-3.5 py-3 text-sm font-bold">
          Saving is off: set AGENT_KEY_SECRET (24 or more characters) in the environment first. It is what keeps saved keys sealed.
        </p>
      )}
      <Section
        title="Keys and settings"
        icon={KeyRound}
        action={
          <button type="button" onClick={() => void signOut()} className="inline-flex h-8 items-center gap-1.5 text-sm font-bold text-primary underline-offset-4 hover:underline">
            <LogOut className="size-4" aria-hidden /> Sign out
          </button>
        }
      >
        {settings ? settings.map((s) => <SettingRow key={s.name} s={s} canSave={canSave} onChanged={setSettings} />) : <div className="p-4"><Skeleton className="h-24 w-full" /></div>}
      </Section>
      <Section title="Database" icon={Database}>
        <DatabaseViewer />
      </Section>
      <Section title="Backup" icon={Database}>
        <div className="flex flex-col gap-3 px-4 py-4">
          <p className="text-xs leading-relaxed text-muted-foreground">Download every table as one file you keep. Saved keys stay sealed in it, as in the database.</p>
          <BackupButton />
        </div>
      </Section>
      <p className="text-xs leading-relaxed text-muted-foreground">
        A value set here wins over the same name in the environment. Removing it goes back to the environment&apos;s. Saved keys are stored sealed, and a key is never shown again, only its last four characters.
      </p>
    </div>
  );
}
