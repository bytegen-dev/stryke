"use client";

import { KeyRound } from "lucide-react";
import { useTranslations } from "next-intl";
import { useEffect, useState } from "react";
import { MarkLoader } from "@/components/MarkLoader";
import { PRIVY_START_EVENT, PRIVY_STATUS_EVENT, type PrivyStatus } from "@/lib/privy/client.ts";

/**
 * For someone who signed in with email or Google but whose browser has lost Privy's own login (a home screen app keeps its own storage, and a login can lapse), so the Stryke wallet is
 * not there to sign with. Pressing it runs the sign-in again: Privy logs them in, finds (or makes) their wallet, and the paper trading screen picks it up.
 */
export function ReplayWalletPrompt() {
  const t = useTranslations("demo");
  const [status, setStatus] = useState<PrivyStatus>({ busy: false });
  useEffect(() => {
    const on = (e: Event) => setStatus((e as CustomEvent<PrivyStatus>).detail);
    window.addEventListener(PRIVY_STATUS_EVENT, on);
    return () => window.removeEventListener(PRIVY_STATUS_EVENT, on);
  }, []);
  return (
    <div className="flex flex-col items-center gap-2">
      <button type="button" onClick={() => window.dispatchEvent(new Event(PRIVY_START_EVENT))} disabled={status.busy} className="cut-btn cut-btn-solid inline-flex h-11 items-center gap-2 px-6 text-sm font-bold disabled:opacity-50">
        {status.busy ? <MarkLoader className="size-4" /> : <KeyRound className="size-4" aria-hidden />} {status.busy ? t("signingIn") : t("useStryke")}
      </button>
      {status.error && <p role="alert" className="max-w-sm text-xs font-bold text-destructive">{status.error}</p>}
    </div>
  );
}
