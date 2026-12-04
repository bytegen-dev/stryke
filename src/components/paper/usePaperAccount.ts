"use client";

import { useCallback, useEffect, useState } from "react";
import { useSigningWallet } from "@/components/SigningWalletProvider";
import { devnetSol, readPaperAccount } from "@/lib/paper/account";
import { PAPER_CHANGED_EVENT } from "@/lib/paper/events.ts";
import { MIN_SOL_TO_OPEN, MIN_SOL_TO_TRADE } from "@/lib/paper/messages.ts";
import type { PaperAccountView } from "@/lib/paper/positions.ts";
import type { PaperBook } from "@/lib/paper/book.ts";
import { PAPER_RPC } from "@/lib/paper/account";

interface Read {
  owner: string;
  account: PaperAccountView | null;
  /** The wallet's test SOL for network fees, or null when it could not be read. */
  fee: number | null;
  failed: boolean;
}

/**
 * The paper account of the wallet that signs for it, read from the test network: the account (or none yet), the wallet's test SOL for fees, and whether that is too little for
 * the next transaction. `book` is which of the wallet's two accounts: paper SOL (the default) or pUSD. It reads again when the account changes elsewhere (a trade a CoTrader suggested) and when the person comes back from the faucet's tab.
 */
export function usePaperAccount(book: PaperBook = "sol") {
  const { paperSigner: signer, isReplayWallet, hasReplayWallet, disconnect, replayChecked } = useSigningWallet();
  const [read, setRead] = useState<Read | null>(null);
  const [tries, setTries] = useState(0);
  const owner = signer?.address ?? null;
  const reading = Boolean(owner && read?.owner !== owner);

  useEffect(() => {
    if (!owner) return;
    let alive = true;
    void (async () => {
      try {
        const [account, fee] = await Promise.all([readPaperAccount(owner, PAPER_RPC, book), devnetSol(owner).catch(() => null)]);
        if (alive) setRead({ owner, account, fee, failed: false });
      } catch {
        if (alive) setRead({ owner, account: null, fee: null, failed: true });
      }
    })();
    return () => {
      alive = false;
    };
  }, [owner, tries, book]);

  const account = read?.owner === owner ? read?.account ?? null : null;
  const fee = read?.owner === owner ? read?.fee ?? null : null;
  const needed = account ? MIN_SOL_TO_TRADE : MIN_SOL_TO_OPEN;
  const lowFee = fee !== null && fee < needed;

  // Back from the faucet's tab: look at the balance again.
  useEffect(() => {
    if (!lowFee) return;
    const again = () => setTries((t) => t + 1);
    window.addEventListener("focus", again);
    return () => window.removeEventListener("focus", again);
  }, [lowFee]);

  // A paper trade made from a CoTrader's suggestion, or an account opened, somewhere other than where this is used.
  useEffect(() => {
    const again = () => setTries((t) => t + 1);
    window.addEventListener(PAPER_CHANGED_EVENT, again);
    return () => window.removeEventListener(PAPER_CHANGED_EVENT, again);
  }, []);

  /** After a transaction: the account as it is now, and the wallet's test SOL again (rent and fees have come out of it). */
  const refresh = useCallback(
    async (next: PaperAccountView | null, keep?: PaperAccountView | null) => {
      if (!signer) return;
      const f = await devnetSol(signer.address).catch(() => null);
      setRead((r) => ({ owner: signer.address, account: next ?? keep ?? null, fee: f ?? r?.fee ?? null, failed: false }));
    },
    [signer],
  );

  const retry = useCallback(() => {
    setRead(null);
    setTries((t) => t + 1);
  }, []);
  const again = useCallback(() => setTries((t) => t + 1), []);

  return { signer, isReplayWallet, hasReplayWallet, disconnect, replayChecked, account, fee, needed, lowFee, reading, failed: read?.failed ?? false, refresh, retry, again };
}
