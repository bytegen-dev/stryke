"use client";

import { useState } from "react";
import { ConnectButton, SESSION_EVENT } from "@/components/ConnectButton";
import { SIGNOUT_EVENT } from "@/lib/privy/client.ts";
import { useMe } from "@/components/useMe";

/** The account page's body: a prompt to connect when nobody is signed in, or the wallet, the plan and the credits with a way to sign out. */
export function AccountPanel() {
  const me = useMe();
  const [leaving, setLeaving] = useState(false);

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
        <h2 className="text-lg font-bold">Connect your wallet</h2>
        <p className="text-sm leading-relaxed text-muted-foreground">Signing in is a signature from your wallet. It proves the wallet is yours, sends no transaction and costs nothing. Your account is tied to that address.</p>
        <ConnectButton align="start" />
      </section>
    );
  }
  return (
    <section className="flex max-w-xl flex-col gap-5 border border-border bg-secondary p-5 sm:p-6" aria-label="Your account">
      <dl className="flex flex-col gap-4 text-sm">
        <div className="flex flex-col gap-1">
          <dt className="text-muted-foreground">Wallet</dt>
          <dd className="font-bold break-all">{me.account.wallet}</dd>
        </div>
        <div className="flex flex-col gap-1">
          <dt className="text-muted-foreground">Plan</dt>
          <dd className="font-bold capitalize">{me.account.plan}</dd>
        </div>
        <div className="flex flex-col gap-1">
          <dt className="text-muted-foreground">Credits</dt>
          <dd className="font-bold tabular-nums">{me.credits.toLocaleString("en-US")}</dd>
          <dd className="text-xs leading-snug text-muted-foreground">Credits are what costly things use, such as scoring calls and chat replies. They are not on sale yet.</dd>
        </div>
      </dl>
      <button type="button" onClick={() => void signOut()} disabled={leaving} className="w-fit text-sm font-bold text-foreground underline underline-offset-4 hover:text-primary disabled:opacity-60">
        Sign out
      </button>
    </section>
  );
}
