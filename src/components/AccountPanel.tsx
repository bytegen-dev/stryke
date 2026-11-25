"use client";

import { Check, Copy, LogOut } from "lucide-react";
import { useState } from "react";
import { ConnectButton, SESSION_EVENT } from "@/components/ConnectButton";
import { Pill } from "@/components/kit/kit";
import { WalletAvatar } from "@/components/kit/WalletAvatar";
import { useMe } from "@/components/useMe";
import { shortMint } from "@/lib/format.ts";
import { SIGNOUT_EVENT } from "@/lib/privy/client.ts";

const LOGIN_NAMES: Record<string, string> = { email: "Email", google: "Google", twitter: "X" };

/** The account screen: who is signed in and how, and the way to sign out. */
export function AccountPanel() {
  const me = useMe();
  const [leaving, setLeaving] = useState(false);
  const [copied, setCopied] = useState(false);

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

  if (me === undefined) return <p className="animate-pulse text-sm text-muted-foreground">Loading&hellip;</p>;
  if (me === null) {
    return (
      <section className="flex max-w-xl flex-col gap-4 border border-border bg-secondary p-5 sm:p-6" aria-label="Sign in">
        <h2 className="text-lg font-bold">Connect to continue</h2>
        <p className="text-sm leading-relaxed text-muted-foreground">Sign in to see your account.</p>
        <ConnectButton align="start" />
      </section>
    );
  }

  const { wallet, plan, login } = me.account;
  const rows: [string, React.ReactNode][] = [
    ["Signed in with", login ? LOGIN_NAMES[login] ?? "Email or Google" : "A wallet extension"],
    ["Plan", <Pill key="plan" tone="good" className="capitalize">{plan}</Pill>],
    ["Wallet", <span key="w" className="break-all font-bold">{wallet}</span>],
  ];

  return (
    <div className="flex max-w-2xl flex-col gap-6">
      <section aria-label="Your account" className="cut-card flex flex-col gap-6 p-5 sm:p-6">
        <div className="flex items-center gap-4">
          <WalletAvatar address={wallet} size={64} />
          <div className="flex min-w-0 flex-col gap-1">
            <div className="flex items-center gap-2">
              <h2 className="font-heading text-2xl font-bold tracking-tight">{shortMint(wallet)}</h2>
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
            <p className="text-sm text-muted-foreground">Your co-trader account</p>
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
        <button type="button" onClick={() => void signOut()} disabled={leaving} className="inline-flex w-fit items-center gap-2 text-sm font-bold underline underline-offset-4 hover:text-primary disabled:opacity-60">
          <LogOut className="size-4" aria-hidden /> Sign out
        </button>
      </section>
    </div>
  );
}
