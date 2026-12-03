"use client";

import { useRouter } from "next/navigation";
import { useEffect, useState } from "react";
import { Modal } from "@/components/kit/Modal";
import { PerpOrderDialog } from "@/components/perps/PerpOrderDialog";
import { PerpCloseDialog } from "@/components/perps/PerpPositionDialogs";
import { usePaperPerps } from "@/components/perps/usePaperPerps";
import { perpCard } from "@/components/perps/perpCard";
import { useSettings } from "@/components/SettingsProvider";
import { perpDoneMessage, type PerpProposal } from "@/lib/agent/perpTrade.ts";
import { PAPER_TRADE_DONE_EVENT, PERP_TRADE_EVENT } from "@/lib/paper/events.ts";
import type { PerpAction } from "@/lib/server/paperPerps.ts";

type Opened = { proposal: PerpProposal; agentId?: string; key: number };

/**
 * Where a paper perps order a CoTrader suggested is reviewed, from whichever screen the chat is on. When the person presses Review on its card, the order dialog (or the close
 * dialog) opens filled in, at the price of that moment, and nothing happens until they press its button. It reads the paper perps account only while a dialog is open.
 */
export function PerpTradeHost() {
  const [open, setOpen] = useState<Opened | null>(null);
  useEffect(() => {
    const on = (e: Event) => {
      const { agentId, ...proposal } = ((e as CustomEvent<PerpProposal & { agentId?: string }>).detail ?? {}) as PerpProposal & { agentId?: string };
      if (proposal.kind === "perp" && proposal.market) setOpen({ proposal, agentId, key: Date.now() });
    };
    window.addEventListener(PERP_TRADE_EVENT, on);
    return () => window.removeEventListener(PERP_TRADE_EVENT, on);
  }, []);
  if (!open) return null;
  return <Review key={open.key} proposal={open.proposal} agentId={open.agentId} onClose={() => setOpen(null)} />;
}

function Review({ proposal: p, agentId, onClose }: Omit<Opened, "key"> & { onClose: () => void }) {
  const { account, markets, byName, failed, act, lastAfterOrder } = usePaperPerps();
  const { settings } = useSettings();
  const router = useRouter();

  // Prices or the account can't be read: the Paper trading screen is where that is shown and retried.
  useEffect(() => {
    if (!failed) return;
    onClose();
    router.push("/paper");
  }, [failed, onClose, router]);

  // Once it goes through, the CoTrader that suggested it says so in its chat; a close says what it came to, with its P&L card to share.
  const placing = async (a: PerpAction) => {
    const before = account?.history[0]?.closedAt ?? 0;
    const err = await act(a);
    if (err) return err;
    const closed = a.action === "close" ? lastAfterOrder()?.history.find((h) => h.market === p.market && h.reason === "close" && h.closedAt >= before) : undefined;
    const card = closed ? perpCard(closed, closed.pnl, closed.closedAt, settings.hideBalances) : null;
    const text = perpDoneMessage(p, closed ? { pnl: closed.pnl, margin: closed.marginIn } : null);
    window.dispatchEvent(new CustomEvent(PAPER_TRADE_DONE_EVENT, { detail: { agentId, text, title: p.action === "close" ? "Position closed" : "Position opened", card } }));
    return null;
  };

  if (!account || !markets) return null;
  const market = byName.get(p.market);
  if (p.action === "close") {
    const held = account.positions.find((x) => x.market === p.market);
    if (!held) return <Gone text={`There's no open ${p.symbol} position to close any more.`} onClose={onClose} />;
    return <PerpCloseDialog position={held} onClose={onClose} act={placing} startShare={p.fraction ?? 1} />;
  }
  if (!market) return <Gone text={`${p.symbol} can't be traded right now. Try again later.`} onClose={onClose} />;
  return (
    <PerpOrderDialog
      open
      onClose={onClose}
      markets={markets}
      balance={account.balance}
      act={placing}
      initial={market}
      positions={account.positions}
      start={{ side: p.side, margin: p.margin ?? 0, leverage: p.leverage ?? 1, stopPx: p.stopPx, takePx: p.takePx }}
    />
  );
}

function Gone({ text, onClose }: { text: string; onClose: () => void }) {
  return (
    <Modal open onClose={onClose} title="Nothing to review" className="sm:max-w-md">
      <p className="text-sm leading-relaxed text-muted-foreground">{text}</p>
      <div className="flex justify-end pt-1">
        <button type="button" onClick={onClose} className="cut-btn cut-btn-solid inline-flex h-11 items-center px-6 text-sm font-bold">
          Close
        </button>
      </div>
    </Modal>
  );
}
