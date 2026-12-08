"use client";

import { Wallet } from "lucide-react";
import { useTranslations } from "next-intl";
import { useCallback, useEffect, useState } from "react";
import Link from "next/link";
import { EmptyState, Section } from "@/components/kit/kit";
import { MarkLoader } from "@/components/MarkLoader";
import { useJupiterWallet } from "@/components/perps/useJupiterWallet";
import { useMoney } from "@/components/SettingsProvider";
import type { LivePosition } from "@/lib/predict/live.ts";
import { cn } from "@/lib/utils";

const EVERY_MS = 30_000;

/** The person's open live positions: what each is worth now, with a button to sell it, or to collect it once the market has settled in its favour. Shows nothing when there are none. */
export function LivePositions({ onOpen }: { /** Goes to the markets, to open a position. */ onOpen: () => void }) {
  const t = useTranslations("predict");
  const money = useMoney();
  const { signer, address } = useJupiterWallet();
  const [positions, setPositions] = useState<LivePosition[]>([]);
  const [busy, setBusy] = useState<string | null>(null);
  const [note, setNote] = useState<{ id: string; text: string; bad: boolean } | null>(null);

  const load = useCallback(async () => {
    if (!address) return;
    try {
      const r = await fetch(`/api/predict/live/positions?wallet=${address}`, { cache: "no-store" });
      if (!r.ok) return;
      setPositions(((await r.json()) as { positions: LivePosition[] }).positions);
    } catch {
      /* keep what is shown */
    }
  }, [address]);
  useEffect(() => {
    const first = setTimeout(() => void load(), 0);
    const id = window.setInterval(() => document.visibilityState === "visible" && void load(), EVERY_MS);
    return () => {
      clearTimeout(first);
      window.clearInterval(id);
    };
  }, [load]);

  const act = async (p: LivePosition) => {
    if (!signer || !address || busy) return;
    setBusy(p.id);
    setNote(null);
    try {
      const res = await fetch("/api/predict/live/position", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ wallet: address, position: p.id, action: p.claimable ? "claim" : "close" }) });
      const built = (await res.json().catch(() => ({}))) as { tx?: string; error?: string };
      if (!res.ok || !built.tx) return setNote({ id: p.id, text: built.error ?? t("liveFailed"), bad: true });
      try {
        await signer.signAndSendTransaction(Uint8Array.from(atob(built.tx), (ch) => ch.charCodeAt(0)));
      } catch {
        return setNote({ id: p.id, text: t("declined"), bad: true });
      }
      setNote({ id: p.id, text: t("positionSent"), bad: false });
      setTimeout(() => void load(), 4000);
    } catch {
      setNote({ id: p.id, text: t("liveFailed"), bad: true });
    } finally {
      setBusy(null);
    }
  };

  if (!signer) return <EmptyState icon={Wallet} title={t("positionsEmpty")} action={<Link href="/wallets" className="inline-flex h-11 items-center px-1 text-sm font-bold underline underline-offset-4 hover:text-primary">{t("positionsConnect")}</Link>}>{t("positionsEmptyText")}</EmptyState>;
  if (positions.length === 0) return <EmptyState icon={Wallet} title={t("positionsEmpty")} action={<button type="button" onClick={onOpen} className="cut-btn cut-btn-solid inline-flex h-10 items-center justify-center whitespace-nowrap px-4 text-sm font-bold">{t("positionOpen")}</button>}>{t("positionsEmptyText")}</EmptyState>;
  return (
    <Section icon={Wallet} title={t("positionsTitle")} info={t("positionsInfo")} action={<button type="button" onClick={onOpen} className="cut-btn cut-btn-solid inline-flex h-10 items-center justify-center whitespace-nowrap px-4 text-sm font-bold">{t("positionOpen")}</button>}>
      <ul className="flex flex-col divide-y divide-border">
        {positions.map((p) => (
          <li key={p.id} className="flex flex-wrap items-center gap-x-4 gap-y-3 px-4 py-3">
            <div className="flex min-w-0 flex-1 basis-60 flex-col gap-1">
              <p className="text-sm font-bold text-pretty">{p.title}</p>
              <p className="text-xs text-muted-foreground">
                <span className={cn("font-bold", p.isYes ? "text-primary" : "text-accent")}>{p.isYes ? t("yes") : t("no")}</span> · {t("positionShares", { n: p.contracts.toFixed(2), price: (p.avg * 100).toFixed(1) })}
              </p>
            </div>
            <div className="flex flex-col items-end gap-0.5 tabular-nums">
              <span className="text-sm font-bold">{money(p.claimable ? p.payout || p.value : p.value, "USD")}</span>
              <span className={cn("text-xs", p.pnl >= 0 ? "text-primary" : "text-destructive")}>{p.pnl >= 0 ? "+" : ""}{money(p.pnl, "USD")}</span>
            </div>
            <button type="button" onClick={() => act(p)} disabled={busy !== null} className="cut-btn cut-btn-solid inline-flex h-10 min-w-24 items-center justify-center gap-2 whitespace-nowrap px-4 text-sm font-bold">
              {busy === p.id && <MarkLoader className="size-4" />}
              {p.claimable ? t("positionClaim") : t("positionSell")}
            </button>
            {note?.id === p.id && <p role={note.bad ? "alert" : "status"} className={cn("w-full text-sm text-pretty", note.bad ? "text-destructive" : "text-primary")}>{note.text}</p>}
          </li>
        ))}
      </ul>
    </Section>
  );
}
