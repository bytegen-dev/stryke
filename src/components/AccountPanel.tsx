"use client";

import { DepositDialog } from "@/components/DepositDialog";
import { useDepositWallets } from "@/components/useDepositWallets";
import { Check, Copy, LogOut, Pencil, QrCode, Shuffle } from "lucide-react";
import { useRef, useState } from "react";
import { ConnectButton, SESSION_EVENT } from "@/components/ConnectButton";
import { Pill } from "@/components/kit/kit";
import { Modal } from "@/components/kit/Modal";
import { MarkLoader } from "@/components/MarkLoader";
import { AccountSkeleton } from "@/components/skeletons";
import { Input } from "@/components/ui/input";
import { UserAvatar } from "@/components/UserAvatar";
import { useMe } from "@/components/useMe";
import { MAX_NAME, newSeed } from "@/lib/agent/profile.ts";
import { shrink } from "@/lib/shrinkImage.ts";
import { shortMint } from "@/lib/format.ts";
import { privyEnabled, SIGNOUT_EVENT } from "@/lib/privy/client.ts";
import { WalletKeys } from "@/components/WalletKeys";

const LOGIN_NAMES: Record<string, string> = { email: "Email", google: "Google", twitter: "X" };

/** The fields of how the person is known: a picture (their wallet's, a generated one, or their own) and the name the CoTraders call them by. */
function ProfileForm({ wallet, displayName, avatar, onDone, onCancel }: { wallet: string; displayName: string; avatar: string; onDone: () => void; onCancel: () => void }) {
  const [name, setName] = useState(displayName);
  const [picture, setPicture] = useState(avatar);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const file = useRef<HTMLInputElement>(null);

  async function pick(f: File | undefined) {
    if (!f) return;
    setError(null);
    const url = await shrink(f);
    if (url) setPicture(url);
    else setError("That picture couldn't be used. Choose a PNG, JPEG or WebP image.");
  }

  async function save() {
    setBusy(true);
    setError(null);
    try {
      const res = await fetch("/api/account", { method: "PUT", headers: { "content-type": "application/json" }, body: JSON.stringify({ displayName: name, avatar: picture }) });
      if (!res.ok) throw new Error(((await res.json().catch(() => ({}))) as { error?: string }).error ?? "That didn't save. Try again.");
      window.dispatchEvent(new Event(SESSION_EVENT));
      onDone();
    } catch (e) {
      setError(e instanceof Error ? e.message : "That didn't save. Try again.");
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
      <div className="flex items-center gap-4">
        <UserAvatar wallet={wallet} avatar={picture} size={64} />
        <div className="flex flex-col items-start gap-1.5">
          <span className="text-sm font-bold">Picture</span>
          <div className="flex flex-wrap items-center gap-x-4 gap-y-2">
            <button type="button" onClick={() => setPicture(newSeed())} className="cut-btn inline-flex h-9 items-center gap-2 px-4 text-sm font-bold">
              <Shuffle className="size-4" aria-hidden /> Randomize
            </button>
            <button type="button" onClick={() => file.current?.click()} className="text-sm text-muted-foreground underline underline-offset-4 transition-colors hover:text-foreground">
              Upload your own
            </button>
          </div>
          <input ref={file} type="file" accept="image/png,image/jpeg,image/webp" className="hidden" onChange={(e) => { void pick(e.target.files?.[0]); e.target.value = ""; }} aria-label="Picture file" />
        </div>
      </div>
      <label className="flex flex-col gap-2">
        <span className="text-sm font-bold">Display name</span>
        <Input value={name} onChange={(e) => setName(e.target.value)} maxLength={MAX_NAME} placeholder={shortMint(wallet)} className="h-11 rounded-none px-3 text-sm sm:max-w-xs" />
        <span className="text-xs text-muted-foreground">Your CoTraders call you by this name. Leave it empty to show your wallet address.</span>
      </label>
      {error && <p role="alert" className="border border-destructive/50 bg-destructive/10 px-3.5 py-3 text-sm font-bold">{error}</p>}
      <div className="flex flex-wrap items-center justify-end gap-3">
        <button type="button" onClick={onCancel} disabled={busy} className="inline-flex h-11 items-center px-3 text-sm font-bold underline underline-offset-4 hover:text-primary">
          Cancel
        </button>
        <button type="submit" disabled={busy} className="cut-btn cut-btn-solid inline-flex h-11 items-center gap-2 px-6 text-sm font-bold disabled:opacity-60">
          {busy && <MarkLoader className="size-4" />} Save
        </button>
      </div>
    </form>
  );
}

/** The account screen: who is signed in and how, and the way to sign out. */
export function AccountPanel() {
  const me = useMe();
  const [leaving, setLeaving] = useState(false);
  const [copied, setCopied] = useState(false);
  const [editing, setEditing] = useState(false);
  const [depositing, setDepositing] = useState(false);
  const depositWallets = useDepositWallets();
  const [confirming, setConfirming] = useState(false);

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
      <section className="flex max-w-xl flex-col gap-4 border border-border bg-secondary p-5 sm:p-6" aria-label="Sign in">
        <h2 className="text-lg font-bold">Connect to continue</h2>
        <p className="text-sm leading-relaxed text-muted-foreground">Sign in to see your account.</p>
        <ConnectButton align="start" />
      </section>
    );
  }

  const { wallet, plan, login, displayName, avatar } = me.account;
  const rows: [string, React.ReactNode][] = [
    ["Signed in with", login ? LOGIN_NAMES[login] ?? "Email or Google" : "A wallet extension"],
    ["Plan", <Pill key="plan" tone="good" className="capitalize">{plan}</Pill>],
    ["Wallet", <span key="w" className="break-all font-bold">{wallet}</span>],
  ];

  return (
    <div className="flex max-w-2xl flex-col gap-6">
      <section aria-label="Your account" className="cut-card relative flex flex-col gap-6 p-5 sm:p-6 [&>*:not(.tex-layer)]:relative">
        {/* The site's dotted texture, as Replay's figure cards wear it: very faint, still, and fading out from the top right corner so it never competes with the words. */}
        <span
          aria-hidden
          className="tex-layer"
          style={{ opacity: 0.13, animation: "none", maskImage: "linear-gradient(205deg, #000 0%, rgb(0 0 0 / 0.35) 32%, transparent 62%)", WebkitMaskImage: "linear-gradient(205deg, #000 0%, rgb(0 0 0 / 0.35) 32%, transparent 62%)" }}
        />
        <div className="flex items-center gap-4">
          <UserAvatar wallet={wallet} avatar={avatar} size={64} />
          <div className="flex min-w-0 flex-col gap-1">
            <div className="flex items-center gap-2">
              <h2 className="font-heading text-2xl font-bold tracking-tight">{displayName || shortMint(wallet)}</h2>
              <button
                type="button"
                aria-label="Copy the address"
                onClick={() =>
                  void navigator.clipboard?.writeText(wallet).then(() => {
                    setCopied(true);
                    setTimeout(() => setCopied(false), 1500);
                  })
                }
                className="grid size-8 place-items-center text-muted-foreground transition-colors hover:text-primary"
              >
                {copied ? <Check className="size-4 text-primary" aria-hidden /> : <Copy className="size-4" aria-hidden />}
              </button>
            </div>
            <div className="flex flex-wrap items-center gap-x-4 gap-y-1 text-sm text-muted-foreground">
              <span>Your account</span>
              <button type="button" onClick={() => setEditing(true)} className="inline-flex items-center gap-1.5 font-bold text-primary underline-offset-4 hover:underline">
                <Pencil className="size-3.5" aria-hidden /> Edit profile
              </button>
              {login && (
                <button type="button" onClick={() => setDepositing(true)} className="inline-flex items-center gap-1.5 font-bold text-primary underline-offset-4 hover:underline">
                  <QrCode className="size-3.5" aria-hidden /> Deposit
                </button>
              )}
            </div>
          </div>
        </div>
        <dl className="flex flex-col divide-y divide-border/60 border-y border-border/60 text-sm">
          {rows.map(([k, v]) => (
            <div key={k} className="flex flex-col gap-1 py-3 sm:flex-row sm:items-center sm:justify-between sm:gap-6">
              <dt className="text-muted-foreground">{k}</dt>
              <dd className="font-bold">{v}</dd>
            </div>
          ))}
        </dl>
        <button type="button" onClick={() => setConfirming(true)} disabled={leaving} className="cut-btn cut-btn-danger inline-flex h-11 w-fit items-center gap-2 px-6 text-sm font-bold disabled:opacity-60">
          <LogOut className="size-4" aria-hidden /> Sign out
        </button>
      </section>
      {login && privyEnabled() && <WalletKeys />}
      <Modal open={editing} onClose={() => setEditing(false)} title="Edit your profile" className="sm:max-w-xl">
        {login && <DepositDialog open={depositing} onClose={() => setDepositing(false)} wallets={depositWallets} initial={wallet} />}
        {editing && <ProfileForm wallet={wallet} displayName={displayName} avatar={avatar} onDone={() => setEditing(false)} onCancel={() => setEditing(false)} />}
      </Modal>
      <Modal open={confirming} onClose={() => setConfirming(false)} title="Sign out of Replay?">
        <p className="text-sm leading-relaxed text-muted-foreground">
          You will be signed out of Replay CoTrader on this device. Your wallets, rules and alerts stay on your account — sign back in to pick up where you left off.
        </p>
        <div className="flex flex-wrap items-center justify-end gap-3 pt-1">
          <button type="button" onClick={() => setConfirming(false)} className="inline-flex h-11 items-center px-3 text-sm font-bold underline underline-offset-4 hover:text-primary">
            Stay signed in
          </button>
          <button
            type="button"
            onClick={() => {
              setConfirming(false);
              void signOut();
            }}
            className="cut-btn cut-btn-danger inline-flex h-11 items-center gap-2 px-6 text-sm font-bold"
          >
            <LogOut className="size-4" aria-hidden /> Sign out
          </button>
        </div>
      </Modal>
    </div>
  );
}
