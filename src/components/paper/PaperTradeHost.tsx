"use client";

import { useRouter } from "next/navigation";
import { useEffect, useRef, useState } from "react";
import { PaperTradeDialog } from "@/components/paper/PaperTradeDialog";
import { useSigningWallet } from "@/components/SigningWalletProvider";
import type { PaperProposal } from "@/lib/agent/paperTrade.ts";
import { readPaperAccount } from "@/lib/paper/account";
import { PAPER_CHANGED_EVENT, PAPER_TRADE_EVENT } from "@/lib/paper/events.ts";
import type { PaperAccountView } from "@/lib/paper/positions.ts";
import type { WalletSigner } from "@/lib/wallet/standard.ts";

/**
 * Where a paper trade a CoTrader suggested is reviewed, from whichever screen the chat is on. When the person presses Review on its card, this opens the paper trade dialog with
 * the token, side and amount filled in; the person still approves it in their own wallet like any paper trade. With no wallet to sign with, or no paper account yet, it takes
 * them to the paper trading screen, which is where those are set up. It draws nothing until then.
 */
export function PaperTradeHost() {
  const { paperSigner } = useSigningWallet();
  const router = useRouter();
  const [open, setOpen] = useState<{ proposal: PaperProposal; account: PaperAccountView; signer: WalletSigner } | null>(null);
  const latest = useRef({ paperSigner, router });
  useEffect(() => {
    latest.current = { paperSigner, router };
  });

  useEffect(() => {
    const on = (e: Event) => {
      const proposal = (e as CustomEvent<PaperProposal>).detail;
      const { paperSigner: signer, router: nav } = latest.current;
      if (!proposal || !signer) return nav.push("/paper");
      void readPaperAccount(signer.address)
        .then((account) => (account ? setOpen({ proposal, account, signer }) : nav.push("/paper")))
        .catch(() => nav.push("/paper"));
    };
    window.addEventListener(PAPER_TRADE_EVENT, on);
    return () => window.removeEventListener(PAPER_TRADE_EVENT, on);
  }, []);

  if (!open) return null;
  const { proposal, account, signer } = open;
  return (
    <PaperTradeDialog
      key={`${proposal.side}-${proposal.mint}-${proposal.amount}`}
      startSide={proposal.side}
      open
      onClose={() => setOpen(null)}
      onDone={(next) => {
        if (next) setOpen((o) => (o ? { ...o, account: next } : o));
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
