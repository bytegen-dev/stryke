"use client";

import { Mail, Wallet } from "lucide-react";
import { useEffect, useRef, useState } from "react";
import { MarkLoader } from "@/components/MarkLoader";
import { PRIVY_START_EVENT, PRIVY_STATUS_EVENT, privyEnabled, type PrivyStatus } from "@/lib/privy/client.ts";
import { watchWallets, WalletCancelled, type WalletOption } from "@/lib/wallet/standard.ts";
import { LANDING_URL } from "@/lib/links.ts";
import { cn } from "@/lib/utils";

/** Everyone who shows who is signed in listens for this, so the header and a page agree the moment a sign-in or sign-out happens. */
export const SESSION_EVENT = "replay:session";

export interface Me {
  account: { id: string; wallet: string; plan: string; /** How a Privy login signed in, or null for a wallet extension. */ login: string | null; /** The name they chose to be called, or empty. */ displayName: string; /** Their picture (a seed or an image), or empty for the one made from their wallet. */ avatar: string };
  credits: number;
}

/**
 * "Connect wallet": signs in by having a wallet the visitor already has sign a short message (it sends no transaction and costs nothing). With one wallet installed
 * it goes straight to it; with several it lists them. With none it says so. The whole flow is: the wallet gives its address, the server makes a message for that
 * address, the wallet signs it, and the server checks the signature and starts the session.
 */
export function ConnectButton({ className, size = "md", align = "end", variant = "menu" }: { className?: string; size?: "sm" | "md"; /** Which edge the button and its notes line up with. */ align?: "start" | "end"; /** "screen" lays the choices out in full for the sign-in screen: email or Google first, a wallet second. */ variant?: "menu" | "screen" }) {
  const [wallets, setWallets] = useState<WalletOption[]>([]);
  const [choosing, setChoosing] = useState(false);
  const [busy, setBusy] = useState<string | null>(null);
  const [note, setNote] = useState<string | null>(null);
  const [termsAccepted, setTermsAccepted] = useState(false);
  const finder = useRef<ReturnType<typeof watchWallets> | null>(null);
  // Email and Google sign-in (Privy) runs elsewhere in the page and reports here, so this button can say it is working and show what went wrong.
  const [privyBusy, setPrivyBusy] = useState(false);
  const withPrivy = privyEnabled();

  // Wallets announce themselves as they load, and some a moment late, so they are looked for again shortly.
  useEffect(() => {
    const w = watchWallets(window, (list) => setWallets((prev) => (prev.length === list.length && prev.every((x, i) => x.id === list[i].id) ? prev : list)));
    finder.current = w;
    const timers = [600, 2000].map((ms) => setTimeout(w.refresh, ms));
    return () => {
      timers.forEach(clearTimeout);
      w.stop();
    };
  }, []);

  useEffect(() => {
    const onStatus = (e: Event) => {
      const status = (e as CustomEvent<PrivyStatus>).detail;
      setPrivyBusy(status.busy);
      if (status.error) setNote(status.error);
    };
    window.addEventListener(PRIVY_STATUS_EVENT, onStatus);
    return () => window.removeEventListener(PRIVY_STATUS_EVENT, onStatus);
  }, []);

  function startPrivy() {
    setChoosing(false);
    setNote(null);
    window.dispatchEvent(new Event(PRIVY_START_EVENT));
  }

  async function signInWith(w: WalletOption) {
    setBusy(w.label);
    setNote(null);
    setChoosing(false);
    try {
      let message = "";
      const { signature } = await w.signIn(async (address) => {
        const res = await fetch("/api/auth/challenge", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ address }) });
        const j = (await res.json().catch(() => null)) as { message?: unknown; error?: unknown } | null;
        if (!res.ok || typeof j?.message !== "string") throw new Error(typeof j?.error === "string" ? j.error : "Couldn't start the sign-in.");
        message = j.message;
        return message;
      });
      const res = await fetch("/api/auth/verify", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ message, signature }) });
      const j = (await res.json().catch(() => null)) as { error?: unknown } | null;
      if (!res.ok) throw new Error(typeof j?.error === "string" ? j.error : "Couldn't sign you in.");
      window.dispatchEvent(new Event(SESSION_EVENT));
    } catch (e) {
      setNote(e instanceof WalletCancelled ? "Cancelled. Nothing was signed." : e instanceof Error ? e.message : "Couldn't sign you in.");
    } finally {
      setBusy(null);
    }
  }

  function start() {
    finder.current?.refresh();
    // With email and Google sign-in on, there is always something to choose from, so the menu always opens.
    if (withPrivy) {
      setNote(null);
      setChoosing((c) => !c);
      return;
    }
    if (wallets.length === 0) {
      setNote("No Solana wallet found in this browser. Install Phantom, Solflare or Backpack, or open this page in your wallet's own browser.");
      return;
    }
    setNote(null);
    if (wallets.length === 1) void signInWith(wallets[0]);
    else setChoosing((c) => !c);
  }

  function startWallet() {
    finder.current?.refresh();
    setNote(null);
    if (wallets.length === 0) setNote("No Solana wallet found in this browser. Install Phantom, Solflare or Backpack, or open this page in your wallet's own browser.");
    else if (wallets.length === 1) void signInWith(wallets[0]);
    else setChoosing((c) => !c);
  }

  if (variant === "screen") {
    const working = busy !== null || privyBusy;
    return (
      <div className={cn("flex w-full flex-col gap-3", className)}>
        <label className="mx-auto flex w-full items-start justify-center gap-2.5 text-center text-sm leading-relaxed text-muted-foreground">
          <input
            type="checkbox"
            checked={termsAccepted}
            onChange={(event) => setTermsAccepted(event.target.checked)}
            className="mt-0.5 size-4 shrink-0 accent-primary"
          />
          <span>
            I agree to the{" "}
            <a href={`${LANDING_URL}/terms`} target="_blank" rel="noopener noreferrer" className="font-bold text-foreground underline underline-offset-4 hover:text-primary">
              Terms and Conditions
            </a>
            .
          </span>
        </label>
        {withPrivy && (
          <button type="button" onClick={startPrivy} disabled={!termsAccepted || working} className="cut-btn cut-btn-solid inline-flex h-12 w-full items-center justify-center gap-2 text-sm font-bold disabled:opacity-60">
            {privyBusy ? <MarkLoader className="size-4" /> : <Mail className="size-4" aria-hidden />}
            {privyBusy ? "Signing in" : "Continue with email or Google"}
          </button>
        )}
        <button type="button" onClick={startWallet} disabled={!termsAccepted || working} aria-expanded={wallets.length > 1 ? choosing : undefined} className="mx-auto inline-flex items-center gap-1.5 text-sm text-muted-foreground underline underline-offset-4 transition-colors hover:text-foreground disabled:opacity-60">
          {busy ? <MarkLoader className="size-4" /> : null}
          {busy ? `Waiting for ${busy}` : withPrivy ? "Use a wallet instead" : "Connect wallet"}
        </button>
        {choosing && (
          <div role="group" aria-label="Choose a wallet" className="flex flex-col gap-1 border border-border bg-popover p-2">
            {wallets.map((w) => (
              <button key={w.id} type="button" onClick={() => void signInWith(w)} disabled={!termsAccepted || working} className="flex h-9 items-center gap-2 px-2 text-left text-sm font-bold transition-colors hover:bg-muted hover:text-primary disabled:opacity-60">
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
        {note && (
          <p role="status" className="text-center text-xs leading-snug text-muted-foreground">
            {note}
          </p>
        )}
      </div>
    );
  }

  const height = size === "sm" ? "h-9 px-4" : "h-11 px-6";
  return (
    <div className={cn("relative flex flex-col gap-2", align === "end" ? "items-end" : "items-start", className)}>
      <button type="button" onClick={start} disabled={busy !== null || privyBusy} aria-expanded={withPrivy || wallets.length > 1 ? choosing : undefined} className={cn("cut-btn cut-btn-solid inline-flex items-center gap-2 text-sm font-bold disabled:opacity-60", height)}>
        {busy || privyBusy ? <MarkLoader className="size-4" /> : <Wallet className="size-4" aria-hidden />}
        {busy ? `Waiting for ${busy}` : privyBusy ? "Signing in" : size === "sm" ? <>Connect<span className="max-sm:hidden"> wallet</span></> : "Connect wallet"}
      </button>
      {choosing && (
        <div role="group" aria-label="Choose how to sign in" className={cn("absolute top-full z-50 mt-2 flex min-w-52 flex-col gap-1 border border-border bg-popover p-2 shadow-lg", align === "end" ? "right-0" : "left-0")}>
          {withPrivy && (
            <button type="button" onClick={startPrivy} className="flex h-9 items-center gap-2 px-2 text-left text-sm font-bold transition-colors hover:bg-muted hover:text-primary">
              <Mail className="size-4 shrink-0" aria-hidden />
              Email or Google
            </button>
          )}
          {wallets.map((w) => (
            <button key={w.id} type="button" onClick={() => void signInWith(w)} className="flex h-9 items-center gap-2 px-2 text-left text-sm font-bold transition-colors hover:bg-muted hover:text-primary">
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
      {note && (
        <p role="status" className={cn("max-w-xs text-xs leading-snug text-muted-foreground", align === "end" ? "text-right" : "text-left")}>
          {note}
        </p>
      )}
    </div>
  );
}
