"use client";

import { useTranslations } from "next-intl";
import { useEffect, useState } from "react";
import { Modal } from "@/components/kit/Modal";
import { MarkLoader } from "@/components/MarkLoader";
import { describeStrikeProposal, isStrikeProposal, type StrikeProposal } from "@/lib/agent/strikeProposal.ts";
import { PROPOSAL_RESULT_EVENT, STRIKE_TRADE_EVENT } from "@/lib/paper/events.ts";
import { cn } from "@/lib/utils";

type Opened = { proposal: StrikeProposal; agentId?: string; key: number };

const solid = "cut-btn cut-btn-solid inline-flex h-11 items-center justify-center gap-2 whitespace-nowrap px-5 text-sm font-bold disabled:opacity-50";

/**
 * Where a Strike order a CoTrader suggested is confirmed, from whichever screen the chat is on. Pressing Review on its card opens this dialog with the order; nothing is sent to
 * Strike until the person presses its button. The size is worked out at the price of that moment.
 */
export function StrikeTradeHost() {
  const [open, setOpen] = useState<Opened | null>(null);
  useEffect(() => {
    const on = (e: Event) => {
      const { agentId, ...proposal } = ((e as CustomEvent).detail ?? {}) as StrikeProposal & { agentId?: string };
      if (isStrikeProposal(proposal)) setOpen({ proposal, agentId, key: Date.now() });
    };
    window.addEventListener(STRIKE_TRADE_EVENT, on);
    return () => window.removeEventListener(STRIKE_TRADE_EVENT, on);
  }, []);
  if (!open) return null;
  return <Confirm key={open.key} proposal={open.proposal} agentId={open.agentId} onClose={(placed) => { window.dispatchEvent(new CustomEvent(PROPOSAL_RESULT_EVENT, { detail: { agentId: open.agentId, proposal: open.proposal, result: placed ? "placed" : "declined" } })); setOpen(null); }} />;
}

function Confirm({ proposal: p, onClose }: Opened & { onClose: (placed: boolean) => void }) {
  const t = useTranslations("perps");
  const [busy, setBusy] = useState(false);
  const [problem, setProblem] = useState<string | null>(null);
  const q = p.net === "testnet" ? "?net=testnet" : "";
  const real = p.net === "mainnet";

  const place = async () => {
    setBusy(true);
    setProblem(null);
    try {
      const markets = (await fetch(`/api/perps/strike/markets${q}`, { cache: "no-store" }).then((r) => r.json()).catch(() => null)) as { markets?: { symbol: string; price: number }[] } | null;
      const price = markets?.markets?.find((m) => m.symbol === p.symbol)?.price ?? 0;
      if (!(price > 0)) return setProblem(t("strikeFailed"));
      let body: Record<string, unknown>;
      if (p.action === "open") {
        body = { symbol: p.symbol, side: p.side === "long" ? "buy" : "sell", type: "market", size: (p.sizeUsd! / price).toFixed(6).replace(/0+$/, "").replace(/\.$/, ""), leverage: p.leverage, net: p.net };
      } else {
        const acc = (await fetch(`/api/perps/strike/account${q}`, { cache: "no-store" }).then((r) => r.json()).catch(() => null)) as { positions?: { symbol: string; size: string }[] } | null;
        const held = Number(acc?.positions?.find((x) => x.symbol === p.symbol)?.size);
        if (!Number.isFinite(held) || held === 0) return setProblem(t("strikeFailed"));
        body = { symbol: p.symbol, side: held > 0 ? "sell" : "buy", type: "market", size: (Math.abs(held) * (p.fraction ?? 1)).toFixed(6).replace(/0+$/, "").replace(/\.$/, ""), reduceOnly: true, net: p.net };
      }
      const r = await fetch("/api/perps/strike/order", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify(body) });
      const j = (await r.json().catch(() => null)) as { error?: string } | null;
      if (!r.ok) setProblem(j?.error ?? t("strikeFailed"));
      else onClose(true);
    } finally {
      setBusy(false);
    }
  };

  return (
    <Modal open onClose={() => !busy && onClose(false)} title={p.action === "open" ? t("strikeConfirmOpen") : t("strikeConfirmClose")}>
      <div className="flex flex-col gap-4">
        <p className="text-sm font-bold">{describeStrikeProposal(p)}</p>
        <p className={cn("text-sm text-pretty", real ? "text-destructive" : "text-muted-foreground")}>{real ? t("strikeConfirmReal") : t("strikeConfirmTest")}</p>
        {problem && <p role="alert" className="text-sm text-destructive text-pretty">{problem}</p>}
        <div className="flex flex-wrap items-center gap-x-5 gap-y-3">
          <button type="button" onClick={() => void place()} disabled={busy} className={solid}>
            {busy && <MarkLoader className="size-4" />}
            {p.action === "open" ? (p.side === "long" ? t("strikeOpenLong") : t("strikeOpenShort")) : t("strikeClose")}
          </button>
          <button type="button" onClick={() => onClose(false)} disabled={busy} className="text-sm font-bold underline underline-offset-4 hover:text-primary">{t("strikeNotNow")}</button>
        </div>
      </div>
    </Modal>
  );
}
