"use client";

import { useLinkWithPasskey, usePrivy } from "@privy-io/react-auth";
import { useTranslations } from "next-intl";
import { useState } from "react";
import { MarkLoader } from "@/components/MarkLoader";

/** Privy's errors when the person closes the device's passkey window: nothing went wrong, so nothing is shown. */
const closed = (e: unknown) => e instanceof Error && /exit|closed|cancel|abort|notallowed/i.test(`${e.name} ${e.message}`);

/**
 * The passkeys on an email or Google login, and a way to add one: the device (Face ID, a fingerprint, a security key) is asked once, and from then on the person can sign in
 * with it instead of waiting for an email code. Mounted only inside PrivyProvider, for a Privy login.
 */
export function PasskeyRow() {
  const t = useTranslations("connect");
  const { user, ready, authenticated } = usePrivy();
  const { linkWithPasskey } = useLinkWithPasskey();
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  if (!ready || !authenticated) return <span className="font-normal text-muted-foreground">{t("passkeyUnavailable")}</span>;
  const count = (user?.linkedAccounts ?? []).filter((a) => a.type === "passkey").length;

  const add = async () => {
    setBusy(true);
    setError(null);
    try {
      await linkWithPasskey();
    } catch (e) {
      if (!closed(e)) setError(t("passkeyFailed"));
    } finally {
      setBusy(false);
    }
  };

  return (
    <span className="flex flex-col items-end gap-1">
      <span className="flex items-center gap-3">
        <span className="font-normal text-muted-foreground">{count === 0 ? t("passkeyNone") : t("passkeyCount", { count })}</span>
        <button type="button" onClick={add} disabled={busy} className="corners-diag inline-flex items-center gap-1.5 font-bold text-primary underline-offset-4 hover:underline disabled:opacity-60">
          {busy && <MarkLoader className="size-3.5" />}
          {t("passkeyAdd")}
        </button>
      </span>
      {error && <span role="alert" className="text-xs font-normal text-destructive">{error}</span>}
    </span>
  );
}
