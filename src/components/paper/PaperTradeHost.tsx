"use client";

import { useRouter } from "next/navigation";
import { useEffect, useRef, useState } from "react";
import { PaperTradeDialog } from "@/components/paper/PaperTradeDialog";
import { useSigningWallet } from "@/components/SigningWalletProvider";
import { useSettings } from "@/components/SettingsProvider";
import { soldCost, type PaperProposal } from "@/lib/agent/paperTrade.ts";
import type { PnlCardData } from "@/lib/pnlCard.ts";
import { readPaperAccount } from "@/lib/paper/account";
import { PAPER_CHANGED_EVENT, PAPER_TRADE_DONE_EVENT, PAPER_TRADE_EVENT, PROPOSAL_RESULT_EVENT } from "@/lib/paper/events.ts";
import { unopenedAccount, type PaperAccountView } from "@/lib/paper/positions.ts";
import type { WalletSigner } from "@/lib/wallet/standard.ts";

/**
 * Where a demo trade a CoTrader suggested is reviewed, from whichever screen the chat is on. When the person presses Review on its card, this opens the demo trade dialog with
 * the token, side and amount filled in; the person still approves it in their own wallet like any demo trade (a first one opens the account too). With no wallet to sign
 * with, it takes them to the Demo screen, where that is set up. It draws nothing until then.
 */
export function PaperTradeHost() {
  const { paperSigner } = useSigningWallet();
  const { settings } = useSettings();
  const router = useRouter();
  const [open, setOpen] = useState<{ proposal: PaperProposal; agentId?: string; account: PaperAccountView; opened: boolean; signer: WalletSigner } | null>(null);
  const latest = useRef({ paperSigner, router });
  /** Whether a trade went through while the dialog was open, so closing it can say how the review ended. */
  const placed = useRef(false);
  useEffect(() => {
    latest.current = { paperSigner, router };
  });

  useEffect(() => {
    const on = (e: Event) => {
      const { agentId, ...proposal } = ((e as CustomEvent<PaperProposal & { agentId?: string }>).detail ?? {}) as PaperProposal & { agentId?: string };
      const { paperSigner: signer, router: nav } = latest.current;
      if (!proposal.mint || !signer) return nav.push("/demo");
      placed.current = false;
      void readPaperAccount(signer.address)
        .then((account) => setOpen({ proposal, agentId, account: account ?? unopenedAccount(signer.address), opened: Boolean(account), signer }))
        .catch(() => nav.push("/demo"));
    };
    window.addEventListener(PAPER_TRADE_EVENT, on);
    return () => window.removeEventListener(PAPER_TRADE_EVENT, on);
  }, []);

  if (!open) return null;
  const { proposal, agentId, account, opened, signer } = open;
  return (
    <PaperTradeDialog
      key={`${proposal.side}-${proposal.mint}-${proposal.amount}`}
      startSide={proposal.side}
      open
      onClose={() => {
        window.dispatchEvent(new CustomEvent(PROPOSAL_RESULT_EVENT, { detail: { agentId, proposal, result: placed.current ? "placed" : "declined" } }));
        setOpen(null);
      }}
      onDone={(next, result) => {
        if (result) placed.current = true;
        if (next) setOpen((o) => (o ? { ...o, account: next, opened: true } : o));
        // The chat that suggested it says it was made; a sell comes with its P&L card, to share.
        if (result) {
          const card = result.side === "sell" ? sellCard(account, proposal, result, settings.hideBalances) : null;
          window.dispatchEvent(new CustomEvent(PAPER_TRADE_DONE_EVENT, { detail: { agentId, done: { ...result, symbol: proposal.symbol, withCard: Boolean(card) }, card } }));
        }
        window.dispatchEvent(new Event(PAPER_CHANGED_EVENT));
      }}
      account={account}
      opened={opened}
      trader={signer.address}
      signer={signer}
      initial={{ mint: proposal.mint, symbol: proposal.symbol, name: proposal.name, logo: null }}
      initialAmount={proposal.amount}
      chain={proposal.chain}
    />
  );
}

/** The P&L card of a sell, from the account as it was before it: what the sold tokens had cost (at the average cost) against the dollars they fetched. */
function sellCard(before: PaperAccountView, p: PaperProposal, r: { tokens: number; usd: number }, hide = false): PnlCardData | null {
  const h = before.holdings.find((l) => l.mint === p.mint && l.chain === (p.chain ?? "solana"));
  if (!h) return null;
  const decimals = h.decimals;
  const held = h.amount;
  // A sell of everything is taken as the whole holding, so rounding never leaves a crumb uncounted.
  const raw = r.tokens * 10 ** decimals >= Number(held) * 0.999999 ? held : BigInt(Math.round(r.tokens * 10 ** decimals));
  const cost = soldCost([h], p.mint, raw);
  if (!cost || !(cost.costUsd > 0)) return null;
  return { symbol: p.symbol, name: p.name, mint: p.mint, logo: null, kind: "closed", paper: true, pct: ((r.usd - cost.costUsd) / cost.costUsd) * 100, put: hide ? null : cost.costUsd, worth: hide ? null : r.usd, unit: "USD", openedAt: cost.openedAt, closedAt: Math.floor(Date.now() / 1000), doodle: "solana" };
}
