"use client";

import { LogOut } from "lucide-react";
import { useTranslations } from "next-intl";
import { SESSION_EVENT } from "@/components/ConnectButton";
import { Modal } from "@/components/kit/Modal";
import { SIGNOUT_EVENT } from "@/lib/privy/client.ts";

async function signOut() {
  try {
    await fetch("/api/auth/signout", { method: "POST" });
  } finally {
    // A Privy login is ended too, so it does not sign them straight back in.
    window.dispatchEvent(new Event(SIGNOUT_EVENT));
    window.dispatchEvent(new Event(SESSION_EVENT));
  }
}

/** Asks before signing out. Used by the Account screen and the sidebar's account menu. */
export function SignOutDialog({ open, onClose, onSignOut = signOut }: { open: boolean; onClose: () => void; onSignOut?: () => Promise<void> }) {
  const t = useTranslations("account");
  return (
    <Modal open={open} onClose={onClose} title={t("signOutTitle")}>
      <p className="text-sm leading-relaxed text-muted-foreground">{t("signOutText")}</p>
      <div className="flex flex-wrap items-center justify-end gap-3 pt-1">
        <button type="button" onClick={onClose} className="inline-flex h-11 items-center px-3 text-sm font-bold underline underline-offset-4 hover:text-primary">
          {t("staySignedIn")}
        </button>
        <button
          type="button"
          onClick={() => {
            onClose();
            void onSignOut();
          }}
          className="cut-btn cut-btn-danger inline-flex h-11 items-center gap-2 px-6 text-sm font-bold"
        >
          <LogOut className="size-4" aria-hidden /> {t("signOut")}
        </button>
      </div>
    </Modal>
  );
}
