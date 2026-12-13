"use client";

import { useTranslations } from "next-intl";
import { useEffect, useRef, useState } from "react";
import { Modal } from "@/components/kit/Modal";
import { LiveTradeDialog } from "@/components/predict/LiveTradeDialog";
import { TradeBox } from "@/components/predict/TradeBox";
import { usePredict } from "@/components/predict/usePredict";
import type { LiveEvent, LiveMarket } from "@/lib/predict/live.ts";
import type { PredictProposal } from "@/lib/agent/predictProposal.ts";
import { PREDICT_TRADE_EVENT, PROPOSAL_RESULT_EVENT } from "@/lib/paper/events.ts";

type Opened = { proposal: PredictProposal; agentId?: string; key: number };

/**
 * Where a prediction market trade that a CoTrader suggested is reviewed, from whichever screen the chat is on. Pressing Review on its card opens the trade box for that market,
 * filled in; nothing is bought until the person presses its button. However it ends, the card in the chat shows whether the trade was made.
 */
export function PredictTradeHost() {
  const [open, setOpen] = useState<Opened | null>(null);
  useEffect(() => {
    const on = (e: Event) => {
      const { agentId, ...proposal } = ((e as CustomEvent<PredictProposal & { agentId?: string }>).detail ?? {}) as PredictProposal & { agentId?: string };
      if (proposal.kind === "predict") setOpen({ proposal, agentId, key: Date.now() });
    };
    window.addEventListener(PREDICT_TRADE_EVENT, on);
    return () => window.removeEventListener(PREDICT_TRADE_EVENT, on);
  }, []);
  if (!open) return null;
  const Screen = open.proposal.live ? LiveReview : Review;
  return <Screen key={open.key} proposal={open.proposal} agentId={open.agentId} onClose={() => setOpen(null)} />;
}

function Review({ proposal, agentId, onClose: close }: Omit<Opened, "key"> & { onClose: () => void }) {
  const t = useTranslations("predict");
  const [now] = useState(() => Math.floor(Date.now() / 1000));
  const predict = usePredict(now, proposal.market);
  const made = useRef(false);
  const onClose = () => {
    window.dispatchEvent(new CustomEvent(PROPOSAL_RESULT_EVENT, { detail: { agentId, proposal, result: made.current ? "placed" : "declined" } }));
    close();
  };
  const market = predict.markets.find((m) => m.id === proposal.market) ?? null;
  return (
    <Modal open onClose={onClose} title={proposal.question} className="sm:max-w-md">
      {market ? (
        <TradeBox
          market={market}
          now={now}
          predict={predict}
          initial={{ side: proposal.side, amount: proposal.amount }}
          onPlaced={() => {
            made.current = true;
          }}
        />
      ) : (
        <p className="text-sm text-muted-foreground">{predict.ready ? t("marketGone") : ""}</p>
      )}
    </Modal>
  );
}

/** A live (real money) suggestion: the order dialog for that market, filled in, once the market is found among the live ones. Nothing is bought until the person presses its button and approves it in their wallet. */
function LiveReview({ proposal, agentId, onClose: close }: Omit<Opened, "key"> & { onClose: () => void }) {
  const t = useTranslations("predict");
  const [found, setFound] = useState<{ event: LiveEvent; market: LiveMarket } | null | "none">(null);
  const made = useRef(false);
  useEffect(() => {
    let alive = true;
    fetch("/api/predict/live", { cache: "no-store" })
      .then((r) => (r.ok ? r.json() : null))
      .then((j: { events: LiveEvent[] } | null) => {
        if (!alive) return;
        for (const event of j?.events ?? []) {
          const market = event.markets.find((m) => m.id === proposal.market);
          if (market) return setFound({ event, market });
        }
        setFound("none");
      })
      .catch(() => alive && setFound("none"));
    return () => {
      alive = false;
    };
  }, [proposal.market]);
  const onClose = () => {
    window.dispatchEvent(new CustomEvent(PROPOSAL_RESULT_EVENT, { detail: { agentId, proposal, result: made.current ? "placed" : "declined" } }));
    close();
  };
  if (found === null) return null;
  if (found === "none") {
    return (
      <Modal open onClose={onClose} title={proposal.question} className="sm:max-w-md">
        <p className="text-sm text-muted-foreground">{t("marketGone")}</p>
      </Modal>
    );
  }
  return <LiveTradeDialog open onClose={onClose} event={found.event} market={found.market} initial={{ side: proposal.side, amount: proposal.amount }} onPlaced={() => { made.current = true; }} />;
}
