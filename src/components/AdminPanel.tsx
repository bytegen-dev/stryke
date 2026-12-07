"use client";

import { Database, KeyRound, LogOut } from "lucide-react";
import { useCallback, useEffect, useState } from "react";
import { Pill, Section } from "@/components/kit/kit";
import { MarkLoader } from "@/components/MarkLoader";
import { Input } from "@/components/ui/input";
import { Skeleton } from "@/components/ui/skeleton";
import type { SettingStatus } from "@/lib/server/appSettings.ts";

type Status = { configured: boolean; signedIn: boolean };

const SOURCE: Record<SettingStatus["source"], { label: string; tone: "good" | "muted" | "bad" }> = {
  admin: { label: "Set here", tone: "good" },
  environment: { label: "From the environment", tone: "muted" },
  none: { label: "Not set", tone: "bad" },
};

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
      const res = await fetch("/api/admin/session", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ password }) });
      const j = (await res.json().catch(() => ({}))) as { error?: string };
      if (!res.ok) throw new Error(j.error ?? "That didn't work. Try again.");
      setPassword("");
      setStatus({ configured: true, signedIn: true });
      await loadSettings();
    } catch (e) {
      setError(e instanceof Error ? e.message : "That didn't work. Try again.");
    } finally {
      setBusy(false);
    }
  }

  async function signOut() {
    await fetch("/api/admin/session", { method: "DELETE" }).catch(() => undefined);
    setSettings(null);
    setStatus({ configured: true, signedIn: false });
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
        <p className="text-muted-foreground">Set ADMIN_PASSWORD (12 or more characters) in the environment and deploy again.</p>
      </section>
    );
  }
  if (!status.signedIn) {
    return (
      <form
        aria-label="Sign in"
        className="cut-card flex flex-col gap-4 p-5 sm:p-6"
        onSubmit={(e) => {
          e.preventDefault();
          if (password) void signIn();
        }}
      >
        <label className="flex flex-col gap-2">
          <span className="text-sm font-bold">Admin password</span>
          <span className="flex w-full">
            <Input value={password} onChange={(e) => setPassword(e.target.value)} type="password" autoComplete="current-password" autoFocus className="h-11 min-w-0 flex-1 rounded-none border-r-0 px-3 text-sm" />
            <button type="submit" disabled={busy || !password} className="inline-flex h-11 shrink-0 items-center justify-center gap-2 border border-primary bg-primary px-5 text-sm font-bold text-primary-foreground transition-opacity disabled:opacity-50">
              {busy && <MarkLoader className="size-4" />} Sign in
            </button>
          </span>
        </label>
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
      <Section title="Backup" icon={Database}>
        <div className="flex flex-col gap-3 px-4 py-4">
          <p className="text-xs leading-relaxed text-muted-foreground">Download every table as one file you keep. Saved keys stay sealed in it, as in the database.</p>
          <a href="/api/admin/backup" download className="cut-btn inline-flex h-10 w-fit items-center justify-center px-5 text-sm font-bold">
            Download backup
          </a>
        </div>
      </Section>
      <p className="text-xs leading-relaxed text-muted-foreground">
        A value set here wins over the same name in the environment. Removing it goes back to the environment&apos;s. Saved keys are stored sealed, and a key is never shown again, only its last four characters.
      </p>
    </div>
  );
}
