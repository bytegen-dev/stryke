"use client";

import { DepositDialog } from "@/components/DepositDialog";
import { useDepositWallets } from "@/components/useDepositWallets";
import { Check, Copy, LogOut, Pencil, QrCode, Shuffle } from "lucide-react";
import { useTranslations } from "next-intl";
import { useRef, useState } from "react";
import { ConnectButton, SESSION_EVENT } from "@/components/ConnectButton";
import { Pill } from "@/components/kit/kit";
import { CardDots } from "@/components/kit/CardDots";
import { Modal } from "@/components/kit/Modal";
import { MarkLoader } from "@/components/MarkLoader";
import { AccountSkeleton } from "@/components/skeletons";
import { Input } from "@/components/ui/input";
import { UserAvatar } from "@/components/UserAvatar";
import { useMe } from "@/components/useMe";
import { useSettings } from "@/components/SettingsProvider";
import { MAX_NAME, newSeed } from "@/lib/agent/profile.ts";
import { shrink } from "@/lib/shrinkImage.ts";
import { shortMint } from "@/lib/format.ts";
import { PasskeyRow } from "@/components/PasskeyRow";
import { privyEnabled, SIGNOUT_EVENT } from "@/lib/privy/client.ts";
import { LoginEmail } from "@/components/LoginEmail";
import { WalletKeys } from "@/components/WalletKeys";

/** How a login is named. Email and passkey are words, so they come from the messages; the others are names. */
const LOGIN_NAMES: Record<string, string> = { google: "Google", twitter: "X" };

/** The fields of how the person is known: a picture (their wallet's, a generated one, or their own) and the name the CoTraders call them by. */
function ProfileForm({ wallet, displayName, avatar, onDone, onCancel }: { wallet: string; displayName: string; avatar: string; onDone: () => void; onCancel: () => void }) {
  const t = useTranslations("account");
  const ta = useTranslations("agents");
  const c = useTranslations("common");
  const [name, setName] = useState(displayName);
  const [picture, setPicture] = useState(avatar);
  const [busy, setBusy] = useState(false);
  // The same choice as "Tell CoTraders my name" on the Settings screen, kept in this browser; it is applied with the rest when they save.
  const { settings, set } = useSettings();
  const [shareName, setShareName] = useState(settings.shareName);
  const [error, setError] = useState<string | null>(null);
  const file = useRef<HTMLInputElement>(null);

  async function pick(f: File | undefined) {
    if (!f) return;
    setError(null);
    const url = await shrink(f);
    if (url) setPicture(url);
    else setError(ta("pictureBad"));
  }

  async function save() {
    setBusy(true);
    setError(null);
    try {
      const res = await fetch("/api/account", { method: "PUT", headers: { "content-type": "application/json" }, body: JSON.stringify({ displayName: name, avatar: picture }) });
      if (!res.ok) throw new Error(((await res.json().catch(() => ({}))) as { error?: string }).error ?? t("saveFailed"));
      if (shareName !== settings.shareName) set({ shareName });
      window.dispatchEvent(new Event(SESSION_EVENT));
      onDone();
    } catch (e) {
      setError(e instanceof Error ? e.message : t("saveFailed"));
      setBusy(false);
    }
  }

  return (
    <form
      className="flex flex-col gap-5"
      onSubmit={(e) => {
        e.preventDefault();
        void save();
      }}
    >
      <div className="flex items-end gap-4">
        <UserAvatar wallet={wallet} avatar={picture} size={56} />
        <label className="flex min-w-0 flex-1 flex-col gap-2">
          <span className="text-sm font-bold">{t("displayName")}</span>
          <Input value={name} onChange={(e) => setName(e.target.value)} maxLength={MAX_NAME} required className="h-11 rounded-none px-3 text-sm" />
        </label>
      </div>
      <div className="-mt-2 flex flex-wrap items-center gap-x-5 gap-y-1 text-sm">
        <button type="button" onClick={() => setPicture(newSeed())} className="inline-flex items-center gap-1.5 font-bold text-primary underline-offset-4 hover:underline">
          <Shuffle className="size-3.5" aria-hidden /> {ta("newPicture")}
        </button>
        <button type="button" onClick={() => file.current?.click()} className="text-muted-foreground underline underline-offset-4 transition-colors hover:text-foreground">
          {ta("upload")}
        </button>
        <input ref={file} type="file" accept="image/png,image/jpeg,image/webp" className="hidden" onChange={(e) => { void pick(e.target.files?.[0]); e.target.value = ""; }} aria-label={ta("pictureFile")} />
      </div>
      <label className="flex items-start gap-2.5 text-sm leading-relaxed">
        <input type="checkbox" checked={shareName} onChange={(e) => setShareName(e.target.checked)} className="mt-0.5 size-4 shrink-0 accent-primary" />
        <span>{t("tellName")}</span>
      </label>
      {error && <p role="alert" className="border border-destructive/50 bg-destructive/10 px-3.5 py-3 text-sm font-bold">{error}</p>}
      <div className="flex flex-wrap items-center justify-end gap-3">
        <button type="button" onClick={onCancel} disabled={busy} className="inline-flex h-11 items-center px-3 text-sm font-bold underline underline-offset-4 hover:text-primary">
          {c("cancel")}
        </button>
        <button type="submit" disabled={busy || !name.trim()} className="cut-btn cut-btn-solid inline-flex h-11 items-center gap-2 px-6 text-sm font-bold disabled:opacity-60">
          {busy && <MarkLoader className="size-4" />} {c("save")}
        </button>
      </div>
    </form>
  );
}

/** The account screen: who is signed in and how, and the way to sign out. */
export function AccountPanel() {
  const t = useTranslations("account");
  const c = useTranslations("common");
  const me = useMe();
  const [leaving, setLeaving] = useState(false);
  const [editing, setEditing] = useState(false);
  const [depositing, setDepositing] = useState(false);
  const depositWallets = useDepositWallets();
  const [confirming, setConfirming] = useState(false);
  const [deleting, setDeleting] = useState(false);
  const [deleteFailed, setDeleteFailed] = useState(false);
  const [working, setWorking] = useState(false);

  /** Deletes the account and everything kept for it, then ends the session the way signing out does. */
  async function deleteAccount() {
    setWorking(true);
    setDeleteFailed(false);
    try {
      const res = await fetch("/api/account", { method: "DELETE", headers: { "content-type": "application/json" }, body: JSON.stringify({ confirm: true }) });
      if (!res.ok) throw new Error("failed");
      setDeleting(false);
      window.dispatchEvent(new Event(SIGNOUT_EVENT));
      window.dispatchEvent(new Event(SESSION_EVENT));
    } catch {
      setDeleteFailed(true);
    } finally {
      setWorking(false);
    }
  }

  async function signOut() {
    setLeaving(true);
    try {
      await fetch("/api/auth/signout", { method: "POST" });
    } finally {
      setLeaving(false);
      // A Privy login is ended too, so it does not sign them straight back in.
      window.dispatchEvent(new Event(SIGNOUT_EVENT));
      window.dispatchEvent(new Event(SESSION_EVENT));
    }
  }

  if (me === undefined) return <AccountSkeleton />;
  if (me === null) {
    return (
      <section className="flex max-w-xl flex-col gap-4 border border-border bg-secondary p-5 sm:p-6" aria-label={t("signIn")}>
        <h2 className="text-lg font-bold">{t("connectContinue")}</h2>
        <p className="text-sm leading-relaxed text-muted-foreground">{t("signInToSee")}</p>
        <ConnectButton align="start" />
      </section>
    );
  }

  const { id, wallet, plan, login, displayName, avatar } = me.account;
  const rows: [string, React.ReactNode][] = [
    [t("signedInWith"), login ? <span key="via" className="break-all">{login === "email" ? t("loginEmail") : login === "passkey" ? t("loginPasskey") : (LOGIN_NAMES[login] ?? t("emailOrGoogle"))}{privyEnabled() && <LoginEmail />}</span> : t("walletExt")],
    ...(login && privyEnabled() ? ([[t("loginPasskey"), <PasskeyRow key="passkey" />]] as [string, React.ReactNode][]) : []),
    [t("plan"), <Pill key="plan" tone="good" className="capitalize">{plan}</Pill>],
    [t("wallet"), <CopyValue key="w" value={wallet} label={t("copyAddress")} />],
    ["UID", <CopyValue key="uid" value={id} label={t("copyUid")} />],
  ];

  return (
    <div className="flex max-w-2xl flex-col gap-6">
      <section aria-label={t("yourAccount")} className="cut-card pulse-hover relative [--fill:var(--secondary)]! flex flex-col gap-6 p-5 sm:p-6 [&>*:not(.tex-layer)]:relative">
        {/* The card is filled like the other cards on the screen (bg-secondary), not with the darker card colour, so it matches them on every theme. */}
        {/* Replay's figure-card texture (faint dots fading from the top right corner), with a pool of light on the dots that follows the mouse. */}
        <CardDots />
        <div className="flex items-center gap-4">
          <UserAvatar wallet={wallet} avatar={avatar} size={64} />
          <div className="flex min-w-0 flex-col gap-1">
            <div className="flex items-center gap-2">
              <h2 className="font-heading text-2xl font-bold tracking-tight">{displayName || shortMint(wallet)}</h2>
            </div>
            <div className="flex flex-wrap items-center gap-x-4 gap-y-1 text-sm text-muted-foreground">
              <span>{t("yourAccount")}</span>
              <span className="inline-flex items-center gap-4 whitespace-nowrap">
              <button type="button" onClick={() => setEditing(true)} className="inline-flex items-center gap-1.5 font-bold text-primary underline-offset-4 hover:underline">
                <Pencil className="size-3.5" aria-hidden /> {t("editProfile")}
              </button>
              {login && (
                <button type="button" onClick={() => setDepositing(true)} className="inline-flex items-center gap-1.5 font-bold text-primary underline-offset-4 hover:underline">
                  <QrCode className="size-3.5" aria-hidden /> {c("deposit")}
                </button>
              )}
              </span>
            </div>
          </div>
        </div>
        <dl className="flex flex-col divide-y divide-border/60 border-y border-border/60 text-sm">
          {rows.map(([k, v], i) =>
            // Only how they signed in (a name and an email) may wrap below its label on a phone; the rest stay on one line, a long value cut short with an ellipsis.
            i === 0 ? (
              <div key={k} className="flex flex-col gap-1 py-3 sm:flex-row sm:items-center sm:justify-between sm:gap-6">
                <dt className="text-muted-foreground">{k}</dt>
                <dd className="font-bold">{v}</dd>
              </div>
            ) : (
              <div key={k} className="flex items-center justify-between gap-4 py-3 sm:gap-6">
                <dt className="shrink-0 text-muted-foreground">{k}</dt>
                <dd className="flex min-w-0 justify-end font-bold">{v}</dd>
              </div>
            ),
          )}
        </dl>
        <div className="flex flex-wrap items-center justify-between gap-x-4 gap-y-3">
          <button type="button" onClick={() => setConfirming(true)} disabled={leaving} className="cut-btn cut-btn-danger inline-flex h-11 w-fit items-center gap-2 px-6 text-sm font-bold disabled:opacity-60">
            <LogOut className="size-4" aria-hidden /> {t("signOut")}
          </button>
          {login && privyEnabled() && (
            <p className="ml-auto text-xs text-muted-foreground">
              {t.rich("securedBy", { link: (chunks) => <a href="https://www.privy.io" target="_blank" rel="noreferrer" className="font-bold underline underline-offset-4 hover:text-primary">{chunks}</a> })}
            </p>
          )}
        </div>
        <button type="button" onClick={() => setDeleting(true)} className="w-fit text-sm text-muted-foreground underline underline-offset-4 hover:text-destructive">
          {t("deleteAccount")}
        </button>
      </section>
      {login && privyEnabled() && <WalletKeys />}
      {login && <DepositDialog open={depositing} onClose={() => setDepositing(false)} wallets={depositWallets} initial={wallet} />}
      <Modal open={editing} onClose={() => setEditing(false)} title={t("editTitle")} className="sm:max-w-md">
        {editing && <ProfileForm wallet={wallet} displayName={displayName} avatar={avatar} onDone={() => setEditing(false)} onCancel={() => setEditing(false)} />}
      </Modal>
      <Modal open={deleting} onClose={() => !working && setDeleting(false)} title={t("deleteTitle")}>
        <p className="text-sm leading-relaxed text-muted-foreground">{t("deleteText")}</p>
        {deleteFailed && <p role="alert" className="text-sm text-destructive">{t("deleteFailed")}</p>}
        <div className="flex flex-wrap items-center justify-end gap-3 pt-1">
          <button type="button" onClick={() => setDeleting(false)} disabled={working} className="inline-flex h-11 items-center px-3 text-sm font-bold underline underline-offset-4 hover:text-primary disabled:opacity-60">
            {t("keepAccount")}
          </button>
          <button type="button" onClick={() => void deleteAccount()} disabled={working} className="cut-btn cut-btn-danger inline-flex h-11 items-center gap-2 px-6 text-sm font-bold disabled:opacity-60">
            {t("deleteConfirm")}
          </button>
        </div>
      </Modal>
      <Modal open={confirming} onClose={() => setConfirming(false)} title={t("signOutTitle")}>
        <p className="text-sm leading-relaxed text-muted-foreground">
          {t("signOutText")}
        </p>
        <div className="flex flex-wrap items-center justify-end gap-3 pt-1">
          <button type="button" onClick={() => setConfirming(false)} className="inline-flex h-11 items-center px-3 text-sm font-bold underline underline-offset-4 hover:text-primary">
            {t("staySignedIn")}
          </button>
          <button
            type="button"
            onClick={() => {
              setConfirming(false);
              void signOut();
            }}
            className="cut-btn cut-btn-danger inline-flex h-11 items-center gap-2 px-6 text-sm font-bold"
          >
            <LogOut className="size-4" aria-hidden /> {t("signOut")}
          </button>
        </div>
      </Modal>
    </div>
  );
}

/** A value to read and copy, such as the account's UID: the text, then a copy mark that ticks once it is copied. */
function CopyValue({ value, label }: { value: string; label: string }) {
  const [copied, setCopied] = useState(false);
  return (
    <span className="inline-flex min-w-0 max-w-full items-center gap-1.5">
      <span className="min-w-0 truncate font-bold" title={value}>{value}</span>
      <button
        type="button"
        aria-label={label}
        onClick={() =>
          void navigator.clipboard?.writeText(value).then(() => {
            setCopied(true);
            setTimeout(() => setCopied(false), 1500);
          })
        }
        className="grid size-7 shrink-0 place-items-center text-muted-foreground transition-colors hover:text-primary"
      >
        {copied ? <Check className="size-3.5 text-primary" aria-hidden /> : <Copy className="size-3.5" aria-hidden />}
      </button>
    </span>
  );
}
