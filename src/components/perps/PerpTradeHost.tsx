"use client";

import { useRouter } from "next/navigation";
import { useTranslations } from "next-intl";
import { useCallback, useEffect, useRef, useState } from "react";
import { paperPerpHref } from "@/lib/paper/link.ts";
import { Modal } from "@/components/kit/Modal";
import { PerpOrderDialog } from "@/components/perps/PerpOrderDialog";
import { PerpCloseDialog } from "@/components/perps/PerpPositionDialogs";
import { usePaperPerps } from "@/components/perps/usePaperPerps";
import { useLivePerps } from "@/components/perps/useLivePerps";
import type { PerpMarket } from "@/lib/perps/markets.ts";
import type { AccountView } from "@/lib/perps/paper.ts";
import { perpCard } from "@/components/perps/perpCard";
import { useSettings } from "@/components/SettingsProvider";
import { perpDoneMessage, type PerpProposal } from "@/lib/agent/perpTrade.ts";
import { PAPER_TRADE_DONE_EVENT, PERP_TRADE_EVENT, PROPOSAL_RESULT_EVENT } from "@/lib/paper/events.ts";
import type { PerpAction } from "@/lib/perps/signed.ts";

/** `settled` is told how the review ended: true when the order was placed, false when the dialog was closed without placing it (a copy waiting for an answer uses it). */
type Opened = { proposal: PerpProposal; agentId?: string; key: number; settled?: (placed: boolean) => void };

/**
 * Where a paper perps order a CoTrader suggested is reviewed, from whichever screen the chat is on. When the person presses Review on its card, the order dialog (or the close
 * dialog) opens filled in, at the price of that moment, and nothing happens until they press its button. It reads the paper perps account only while a dialog is open.
 */
export function PerpTradeHost() {
  const [open, setOpen] = useState<Opened | null>(null);
  useEffect(() => {
    const on = (e: Event) => {
      const { agentId, settled, ...proposal } = ((e as CustomEvent<PerpProposal & { agentId?: string; settled?: Opened["settled"] }>).detail ?? {}) as PerpProposal & { agentId?: string; settled?: Opened["settled"] };
      if (proposal.kind === "perp" && proposal.market) setOpen({ proposal, agentId, settled, key: Date.now() });
    };
    window.addEventListener(PERP_TRADE_EVENT, on);
    return () => window.removeEventListener(PERP_TRADE_EVENT, on);
  }, []);
  if (!open) return null;
  const close = (placed: boolean) => {
    setOpen(null);
    open.settled?.(placed);
    // The card in the chat shows how the review ended (a copy waiting for an answer has no card).
    if (!open.settled) window.dispatchEvent(new CustomEvent(PROPOSAL_RESULT_EVENT, { detail: { agentId: open.agentId, proposal: open.proposal, result: placed ? "placed" : "declined" } }));
  };
  const props = { proposal: open.proposal, agentId: open.agentId, quiet: Boolean(open.settled), onClose: close };
  return open.proposal.live ? <LiveReview key={open.key} {...props} /> : <PaperReview key={open.key} {...props} />;
}

type ReviewProps = { proposal: PerpProposal; agentId?: string; /** A copy's review: the CoTrader chat is not told, the copy is. */ quiet?: boolean; onClose: (placed: boolean) => void };

/** A paper order: the paper perps account it is placed on. */
function PaperReview(props: ReviewProps) {
  return <Review {...props} source={{ ...usePaperPerps(), ready: true, home: "/demo?tab=perps" }} />;
}

/** A real order: the live Hyperliquid account of the wallet perps are traded with. */
function LiveReview(props: ReviewProps) {
  const live = useLivePerps();
  return <Review {...props} source={{ ...live, account: live.account, home: "/perps" }} />;
}

interface Source {
  account: AccountView | null;
  markets: PerpMarket[] | null;
  byName: Map<string, PerpMarket>;
  failed: boolean;
  ready: boolean;
  act: (a: PerpAction) => Promise<string | null>;
  lastAfterOrder: () => AccountView | null;
  /** The screen where the account is shown, and a failure to read it is retried. */
  home: string;
}

function Review({ proposal: p, agentId, quiet, onClose: finish, source }: ReviewProps & { source: Source }) {
  const placed = useRef(false);
  const onClose = useCallback(() => finish(placed.current), [finish]);
  const { account, markets, byName, failed, ready, act, lastAfterOrder, home } = source;
  const t = useTranslations("perps");
  const { settings } = useSettings();
  const router = useRouter();

  // Prices or the account can't be read: its own screen is where that is shown and retried.
  useEffect(() => {
    if (!failed) return;
    onClose();
    router.push(home);
  }, [failed, onClose, router, home]);

  // Once it goes through, the CoTrader that suggested it says so in its chat; a close says what it came to, with its P&L card to share.
  const placing = async (a: PerpAction) => {
    const before = account?.history[0]?.closedAt ?? 0;
    const err = await act(a);
    if (err) return err;
    placed.current = true;
    if (quiet) return null;
    const closed = a.action === "close" ? lastAfterOrder()?.history.find((h) => h.market === p.market && h.reason === "close" && h.closedAt >= before) : undefined;
    const card = closed ? perpCard(closed, closed.pnl, closed.closedAt, settings.hideBalances) : null;
    const text = perpDoneMessage(p, closed ? { pnl: closed.pnl, margin: closed.marginIn } : null);
    window.dispatchEvent(new CustomEvent(PAPER_TRADE_DONE_EVENT, { detail: { agentId, text, title: p.action === "close" ? t("positionClosed") : t("positionOpened"), card } }));
    return null;
  };

  if (!account || !markets) return null;
  if (!ready) return <Gone text={t("notOn")} onClose={onClose} />;
  const market = byName.get(p.market);
  if (p.action === "close") {
    const held = account.positions.find((x) => x.market === p.market);
    if (!held) return <Gone text={t("nothingToClose", { symbol: p.symbol })} onClose={onClose} />;
    return <PerpCloseDialog position={held} onClose={onClose} act={placing} startShare={p.fraction ?? 1} />;
  }
  if (!market) return <Gone text={t("cantTrade", { symbol: p.symbol })} onClose={onClose} />;
  return (
    <PerpOrderDialog
      chartHref={paperPerpHref}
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
  const t = useTranslations("perps");
  const c = useTranslations("common");
  return (
    <Modal open onClose={onClose} title={t("nothingToReview")} className="sm:max-w-md">
      <p className="text-sm leading-relaxed text-muted-foreground">{text}</p>
      <div className="flex justify-end pt-1">
        <button type="button" onClick={onClose} className="cut-btn cut-btn-solid inline-flex h-11 items-center px-6 text-sm font-bold">
          {c("close")}
        </button>
      </div>
    </Modal>
  );
}
