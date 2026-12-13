"use client";

import { Plus } from "lucide-react";
import Link from "next/link";
import { cn } from "@/lib/utils";
import { useTranslations } from "next-intl";
import { useState } from "react";
import { CadetPicture } from "@/components/AgentLogo";
import { MarkLoader } from "@/components/MarkLoader";
import { CADET_PROFILE } from "@/lib/agent/profile.ts";

/** Raised when a CoTrader is added, so every screen showing the list reads it again (the same event a saved profile fires). */
const AGENT_PROFILE_EVENT = "replay:agent-profile";

/** Adds Cadet to the account. True when it is there afterwards (already there counts). */
export async function addCadet(): Promise<boolean> {
  try {
    const res = await fetch("/api/agent", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify(CADET_PROFILE) });
    if (!res.ok && res.status !== 409) return false;
    window.dispatchEvent(new Event(AGENT_PROFILE_EVENT));
    return true;
  } catch {
    return false;
  }
}

/**
 * What an account with no CoTrader sees instead of an empty list: Cadet, the in-house CoTrader made for people new to trading, perps and prediction markets, with its pictures
 * taking turns. One press adds it; "Make your own" goes to the form instead. Nothing is added until the person presses the button, so deleting Cadet later stays deleted.
 */
export function CadetBanner({ onAdded, flat }: { onAdded?: () => void; /** Inside a box that already has its own border: no card of its own. */ flat?: boolean }) {
  const t = useTranslations("cadet");
  const [busy, setBusy] = useState(false);
  const [failed, setFailed] = useState(false);

  async function add() {
    setBusy(true);
    setFailed(false);
    if (await addCadet()) onAdded?.();
    else setFailed(true);
    setBusy(false);
  }

  return (
    <div className={cn("relative flex flex-col gap-5 p-5 sm:flex-row sm:items-center sm:gap-7 sm:p-6", !flat && "cut-card border border-border bg-secondary")}>
      <div className="corners corners-on relative size-28 shrink-0 self-center sm:size-32">
        <CadetPicture home={2} live size={128} fill className="border-0" />
      </div>
      <div className="flex min-w-0 flex-1 flex-col gap-3">
        <div>
          <h2 className="font-heading text-xl font-bold text-balance">{t("title")}</h2>
          <p className="mt-1.5 max-w-prose text-sm leading-relaxed text-muted-foreground text-pretty">{t("text")}</p>
        </div>
        <div className="flex flex-wrap items-center gap-x-5 gap-y-2">
          <button type="button" onClick={() => void add()} disabled={busy} className="cut-btn cut-btn-solid inline-flex h-11 items-center gap-2 px-5 text-sm font-bold disabled:opacity-60">
            {busy ? <MarkLoader className="size-4" /> : <Plus className="size-4" aria-hidden />} {t("cta")}
          </button>
          <Link href="/agents?create=1" className="text-sm font-bold text-muted-foreground underline underline-offset-4 transition-colors hover:text-foreground">
            {t("own")}
          </Link>
        </div>
        {failed && <p role="alert" className="text-sm text-destructive">{t("failed")}</p>}
      </div>
    </div>
  );
}
