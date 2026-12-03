"use client";

import { useRouter } from "next/navigation";
import { useEffect, useRef, useState } from "react";
import { PaperTradeDialog } from "@/components/paper/PaperTradeDialog";
import { useSigningWallet } from "@/components/SigningWalletProvider";
import { useSettings } from "@/components/SettingsProvider";
import { soldCost, type PaperProposal } from "@/lib/agent/paperTrade.ts";
import type { PnlCardData } from "@/lib/pnlCard.ts";
import { readPaperAccount } from "@/lib/paper/account";
import { PAPER_CHANGED_EVENT, PAPER_TRADE_DONE_EVENT, PAPER_TRADE_EVENT } from "@/lib/paper/events.ts";
import type { PaperAccountView } from "@/lib/paper/positions.ts";
import type { WalletSigner } from "@/lib/wallet/standard.ts";

/**
 * Where a paper trade a CoTrader suggested is reviewed, from whichever screen the chat is on. When the person presses Review on its card, this opens the paper trade dialog with
 * the token, side and amount filled in; the person still approves it in their own wallet like any paper trade. With no wallet to sign with, or no paper account yet, it takes
 * them to the paper trading screen, which is where those are set up. It draws nothing until then.
 */
export function PaperTradeHost() {
  const { paperSigner } = useSigningWallet();
  const { settings } = useSettings();
  const router = useRouter();
  const [open, setOpen] = useState<{ proposal: PaperProposal; agentId?: string; account: PaperAccountView; signer: WalletSigner } | null>(null);
  const latest = useRef({ paperSigner, router });
  useEffect(() => {
    latest.current = { paperSigner, router };
  });

  useEffect(() => {
    const on = (e: Event) => {
      const { agentId, ...proposal } = ((e as CustomEvent<PaperProposal & { agentId?: string }>).detail ?? {}) as PaperProposal & { agentId?: string };
      const { paperSigner: signer, router: nav } = latest.current;
      if (!proposal.mint || !signer) return nav.push("/paper");
      void readPaperAccount(signer.address)
        .then((account) => (account ? setOpen({ proposal, agentId, account, signer }) : nav.push("/paper")))
        .catch(() => nav.push("/paper"));
    };
    window.addEventListener(PAPER_TRADE_EVENT, on);
    return () => window.removeEventListener(PAPER_TRADE_EVENT, on);
  }, []);

  if (!open) return null;
  const { proposal, agentId, account, signer } = open;
  return (
    <PaperTradeDialog
      key={`${proposal.side}-${proposal.mint}-${proposal.amount}`}
      startSide={proposal.side}
      open
      onClose={() => setOpen(null)}
      onDone={(next, result) => {
        if (next) setOpen((o) => (o ? { ...o, account: next } : o));
        // The chat that suggested it says it was made; a sell comes with its P&L card, to share.
        if (result) {
          const card = result.side === "sell" ? sellCard(account, proposal, result, settings.hideBalances) : null;
          window.dispatchEvent(new CustomEvent(PAPER_TRADE_DONE_EVENT, { detail: { agentId, done: { ...result, symbol: proposal.symbol, withCard: Boolean(card) }, card } }));
        }
        window.dispatchEvent(new Event(PAPER_CHANGED_EVENT));
      }}
      account={account}
      trader={signer.address}
      signer={signer}
      initial={{ mint: proposal.mint, symbol: proposal.symbol, name: proposal.name, logo: null }}
      initialAmount={proposal.amount}
    />
  );
}

/** The P&L card of a sell, from the account as it was before it: what the sold tokens had cost (oldest first) against the paper SOL they fetched. */
function sellCard(before: PaperAccountView, p: PaperProposal, r: { tokens: number; sol: number }, hide = false): PnlCardData | null {
  const lots = before.lots.filter((l) => l.mint === p.mint);
  if (!lots.length) return null;
  const decimals = lots[0].decimals;
  const held = lots.reduce((n, l) => n + l.tokenAmount, 0n);
  // A sell of everything is taken as the whole holding, so rounding never leaves a crumb uncounted.
  const raw = r.tokens * 10 ** decimals >= Number(held) * 0.999999 ? held : BigInt(Math.round(r.tokens * 10 ** decimals));
  const cost = soldCost(lots, p.mint, raw);
  if (!cost || !(cost.costSol > 0)) return null;
  return { symbol: p.symbol, name: p.name, mint: p.mint, logo: null, kind: "closed", paper: true, pct: ((r.sol - cost.costSol) / cost.costSol) * 100, put: hide ? null : cost.costSol, worth: hide ? null : r.sol, unit: "SOL", openedAt: cost.openedAt, closedAt: Math.floor(Date.now() / 1000) };
}
