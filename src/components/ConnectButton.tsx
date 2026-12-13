"use client";

import { Check, Mail, Wallet } from "lucide-react";
import { useTranslations } from "next-intl";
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
  const t = useTranslations("connect");
  const [wallets, setWallets] = useState<WalletOption[]>([]);
  const [choosing, setChoosing] = useState(false);
  const [busy, setBusy] = useState<string | null>(null);
  const [note, setNote] = useState<string | null>(null);
  const [termsAccepted, setTermsAccepted] = useState(false);
  // Set when a way in is pressed before the terms are agreed to: the box is then pointed out.
  const [askTerms, setAskTerms] = useState(false);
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
        if (!res.ok || typeof j?.message !== "string") throw new Error(typeof j?.error === "string" ? j.error : t("startFailed"));
        message = j.message;
        return message;
      });
      const res = await fetch("/api/auth/verify", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ message, signature }) });
      const j = (await res.json().catch(() => null)) as { error?: unknown } | null;
      if (!res.ok) throw new Error(typeof j?.error === "string" ? j.error : t("signInFailed"));
      window.dispatchEvent(new Event(SESSION_EVENT));
    } catch (e) {
      setNote(e instanceof WalletCancelled ? t("cancelled") : e instanceof Error ? e.message : t("signInFailed"));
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
      setNote(t("noWallet"));
      return;
    }
    setNote(null);
    if (wallets.length === 1) void signInWith(wallets[0]);
    else setChoosing((c) => !c);
  }

  function startWallet() {
    finder.current?.refresh();
    setNote(null);
    if (wallets.length === 0) setNote(t("noWallet"));
    else if (wallets.length === 1) void signInWith(wallets[0]);
    else setChoosing((c) => !c);
  }

  if (variant === "screen") {
    const working = busy !== null || privyBusy;
    // The buttons always look ready; pressing one without the terms agreed says what is missing instead of doing nothing.
    return (
      <div className={cn("flex w-full flex-col gap-3", className)}>
        {withPrivy && (
          <button type="button" onClick={() => (termsAccepted ? startPrivy() : setAskTerms(true))} disabled={working} className="cut-btn cut-btn-solid inline-flex h-12 w-full items-center justify-center gap-2 text-sm font-bold disabled:opacity-60">
            {privyBusy ? <MarkLoader className="size-4" /> : <Mail className="size-4" aria-hidden />}
            {privyBusy ? t("signingIn") : t("continueEmail")}
          </button>
        )}
        {withPrivy && (
          <p className="flex items-center gap-3 text-xs text-muted-foreground before:h-px before:flex-1 before:bg-border after:h-px after:flex-1 after:bg-border">{t("or")}</p>
        )}
        <button type="button" onClick={() => (termsAccepted ? startWallet() : setAskTerms(true))} disabled={working} aria-expanded={wallets.length > 1 ? choosing : undefined} className="cut-btn inline-flex h-12 w-full items-center justify-center gap-2 text-sm font-bold disabled:opacity-60">
          {busy ? <MarkLoader className="size-4" /> : <Wallet className="size-4" aria-hidden />}
          {busy ? t("waitingFor", { name: busy }) : t("connectWallet")}
        </button>
        {choosing && (
          <div role="group" aria-label={t("chooseWallet")} className="flex flex-col gap-1 border border-border bg-popover p-2">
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
        <label className="mt-2 flex cursor-pointer items-start justify-center gap-2.5 text-sm leading-relaxed text-muted-foreground">
          <span className={cn("relative mt-1 grid size-4 shrink-0 place-items-center border transition-colors", askTerms && !termsAccepted ? "border-destructive" : "border-muted-foreground/60", "has-checked:border-primary has-checked:bg-primary has-focus-visible:ring-2 has-focus-visible:ring-ring")}>
            <input type="checkbox" checked={termsAccepted} onChange={(event) => setTermsAccepted(event.target.checked)} className="peer absolute inset-0 cursor-pointer appearance-none" />
            <Check className="pointer-events-none size-3 text-primary-foreground opacity-0 peer-checked:opacity-100" strokeWidth={3.5} aria-hidden />
          </span>
          <span>
            {t.rich("agree", { link: (chunks) => <a href={`${LANDING_URL}/terms`} target="_blank" rel="noopener noreferrer" className="font-bold text-foreground underline underline-offset-4 hover:text-primary">{chunks}</a> })}
          </span>
        </label>
        {askTerms && !termsAccepted && (
          <p role="alert" className="text-center text-xs text-destructive">
            {t("agreeFirst")}
          </p>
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
        {busy ? t("waitingFor", { name: busy }) : privyBusy ? t("signingIn") : size === "sm" ? <><span className="sm:hidden">{t("connect")}</span><span className="max-sm:hidden">{t("connectWallet")}</span></> : t("connectWallet")}
      </button>
      {choosing && (
        <div role="group" aria-label={t("chooseHow")} className={cn("absolute top-full z-50 mt-2 flex min-w-52 flex-col gap-1 border border-border bg-popover p-2 shadow-lg", align === "end" ? "right-0" : "left-0")}>
          {withPrivy && (
            <button type="button" onClick={startPrivy} className="flex h-9 items-center gap-2 px-2 text-left text-sm font-bold transition-colors hover:bg-muted hover:text-primary">
              <Mail className="size-4 shrink-0" aria-hidden />
              {t("emailOrGoogle")}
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
