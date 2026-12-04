"use client";

import { FlaskConical, Wallet, Zap } from "lucide-react";
import Link from "next/link";
import { useCallback, useEffect, useMemo, useState } from "react";
import { Section } from "@/components/kit/kit";
import { PnlCardDialog, ShareButton } from "@/components/PnlCardDialog";
import { PositionRows } from "@/components/PositionRows";
import { TestSolDialog } from "@/components/paper/TestSolDialog";
import { PaperTradeDialog } from "@/components/paper/PaperTradeDialog";
import { usePaperAccount } from "@/components/paper/usePaperAccount";
import { useNativeUsd, useSettings } from "@/components/SettingsProvider";
import { useTokenBriefs } from "@/components/useTokenBriefs";
import { MarkLoader } from "@/components/MarkLoader";
import { paperTokenHref, readTrade } from "@/lib/paper/link.ts";
import { waitForChange } from "@/lib/paper/account";
import { STARTING_BALANCE_USD, bookFor } from "@/lib/paper/book.ts";
import { paperError } from "@/lib/paper/messages.ts";
import { PAPER_CHAIN, buildInitAccountTx } from "@/lib/paper/tx";
import type { ChainId } from "@/lib/chain/chains.ts";
import { positionCard, type PnlCardData } from "@/lib/pnlCard.ts";
import { paperPositions, priceInSol } from "@/lib/paper/positions.ts";
import { WSOL } from "@/lib/wallet/swap.ts";

const START_USD = Number(STARTING_BALANCE_USD / 1_000_000_000n);

/**
 * What a token's paper trading page has where the live page has "Your position": the paper position in this token, and Buy and Sell that open the paper trade dialog.
 * Live trading is the link on the left, where the live page has Paper trade. Without a paper account, the way to set one up replaces the buttons. An address with
 * `?trade=buy` (or sell) opens that dialog on arrival once the account is known.
 *
 * A token on an EVM chain trades from the wallet's pUSD account instead, in dollars. That account is opened here, with one approval, when there is none yet.
 */
export function PaperTokenSection({ token, now, chain = "solana" }: { token: { mint: string; symbol: string; name: string; logo: string | null }; now: number; chain?: ChainId }) {
  const book = bookFor(chain);
  const usd = book === "usd";
  const p = usePaperAccount(book);
  const [opening, setOpening] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const ratesSolUsd = useNativeUsd()("SOL");
  const { settings } = useSettings();
  const [card, setCard] = useState<PnlCardData | null>(null);
  const solBriefs = useTokenBriefs([WSOL]);
  const tokenBriefs = useTokenBriefs([token.mint], chain);
  const briefs = { ...solBriefs, ...tokenBriefs };
  const solUsd = briefs[WSOL]?.priceUsd ?? ratesSolUsd;
  const [dialog, setDialog] = useState<"buy" | "sell" | null>(null);
  const [sol, setSol] = useState<"buy" | "sell" | null>(null);
  const [auto, setAuto] = useState<"buy" | "sell" | null>(() => (typeof window === "undefined" ? null : readTrade(window.location.search)));

  const tokenUsd = tokenBriefs[token.mint]?.priceUsd;
  const positions = useMemo(() => {
    const lots = (p.account?.lots ?? []).filter((l) => (usd ? l.mint.toLowerCase() === token.mint.toLowerCase() && l.chain === chain : l.mint === token.mint));
    return usd ? paperPositions<"SOL" | "USD">(lots, () => (tokenUsd && tokenUsd > 0 ? tokenUsd : null), "USD") : paperPositions<"SOL" | "USD">(lots, () => priceInSol(tokenUsd, solUsd), "SOL");
  }, [p.account, token.mint, tokenUsd, solUsd, usd, chain]);

  const shareCard = positions[0] ? positionCard(positions[0], { symbol: token.symbol, name: token.name, logo: token.logo ?? briefs[token.mint]?.logo }, { paper: true, hide: settings.hideBalances }) : null;

  /** Asks for a trade: with too little test SOL for the network fee, the Get test SOL dialog comes first. */
  const ask = useCallback((side: "buy" | "sell") => (p.lowFee ? setSol(side) : setDialog(side)), [p.lowFee]);

  // Arriving with ?trade=...: open that dialog once the account is known, then take the word out of the address.
  useEffect(() => {
    if (!auto || !p.replayChecked || p.reading) return;
    const id = setTimeout(() => {
      if (p.account) ask(auto);
      setAuto(null);
      window.history.replaceState(null, "", `${window.location.pathname}${usd ? `?chain=${chain}` : ""}`);
    }, 0);
    return () => clearTimeout(id);
  }, [auto, p.replayChecked, p.reading, p.account, ask, usd, chain]);

  /** Opens the pUSD account: one approval in the wallet, then the account as it is on the chain. */
  const openUsd = async () => {
    if (!p.signer) return;
    setOpening(true);
    setError(null);
    try {
      await p.signer.signAndSendTransaction(await buildInitAccountTx(p.signer.address, "usd"), { chain: PAPER_CHAIN });
      const next = await waitForChange(p.signer.address, (a) => a !== null, 30, "usd");
      await p.refresh(next);
      if (!next) setError("It was sent, but your account hasn't updated yet. Check again in a moment.");
    } catch (e) {
      setError(paperError(e));
    } finally {
      setOpening(false);
    }
  };

  const live = (
    <Link href={usd ? `/token/${token.mint}?chain=${chain}` : `/token/${token.mint}`} className="mr-auto inline-flex h-9 items-center gap-2 border border-border px-3 text-sm font-bold transition-colors hover:border-primary/50">
      <Zap className="size-4 text-primary" aria-hidden /> Live trading
    </Link>
  );
  const ready = Boolean(p.signer && p.account);
  // A wallet that can sign but has no pUSD account yet opens one here; one with no paper SOL account is sent to the Paper screen to set up.
  const canOpenUsd = usd && Boolean(p.signer) && !p.account && !p.reading && !p.failed;

  return (
    <Section title="Your paper position" icon={FlaskConical} action={positions.length > 0 ? <ShareButton onClick={() => setCard(shareCard)} disabled={!shareCard} /> : undefined}>
      <div className="px-4">
        {positions.length > 0 ? (
          <PositionRows positions={positions} now={now} briefs={tokenBriefs} hrefFor={(m) => paperTokenHref(m, undefined, chain)} />
        ) : (
          <p className="py-4 text-sm text-muted-foreground">
            {ready ? `You hold no ${token.symbol || "of this token"} in your ${usd ? "pUSD" : "paper"} account.` : canOpenUsd ? `Tokens on this chain are paper traded in pUSD, practice dollars. Your pUSD account starts with ${START_USD.toLocaleString("en-US")} pUSD.` : "Set up your paper account to practice with this token."}
          </p>
        )}
      </div>
      <div className="flex items-center justify-end gap-2 border-t border-border px-4 py-3">
        {live}
        {ready ? (
          <>
            <button type="button" onClick={() => ask("buy")} className="inline-flex h-9 items-center border border-primary bg-primary px-5 text-sm font-bold text-primary-foreground transition-opacity hover:opacity-90">
              Buy
            </button>
            <button type="button" onClick={() => ask("sell")} className="inline-flex h-9 items-center border border-destructive bg-destructive/10 px-5 text-sm font-bold text-destructive transition-colors hover:bg-destructive hover:text-white">
              Sell
            </button>
          </>
        ) : canOpenUsd ? (
          <button type="button" onClick={() => (p.lowFee ? setSol("buy") : void openUsd())} disabled={opening} className="inline-flex h-9 items-center gap-2 border border-primary bg-primary px-5 text-sm font-bold text-primary-foreground transition-opacity hover:opacity-90 disabled:opacity-50">
            {opening ? <MarkLoader className="size-4" /> : <Wallet className="size-4" aria-hidden />} {opening ? "Waiting for your wallet" : "Open pUSD account"}
          </button>
        ) : (
          <Link href="/paper" className="inline-flex h-9 items-center gap-2 border border-primary bg-primary px-5 text-sm font-bold text-primary-foreground transition-opacity hover:opacity-90">
            <Wallet className="size-4" aria-hidden /> Set up paper trading
          </Link>
        )}
      </div>
      {error && <p role="alert" className="border-t border-border px-4 py-3 text-sm font-bold text-destructive">{error}</p>}

      <PnlCardDialog card={card} onClose={() => setCard(null)} />
      {p.signer && (p.account || canOpenUsd) && (
        <TestSolDialog
          open={sol !== null}
          onClose={() => setSol(null)}
          signer={p.signer}
          balance={p.fee}
          needed={p.needed}
          opening={!p.account}
          continueLabel={!p.account ? "Open pUSD account" : sol === "sell" ? "Sell" : "Buy"}
          onContinue={() => {
            const next = sol;
            setSol(null);
            if (!p.account) void openUsd();
            else if (next) setDialog(next);
          }}
          onGot={p.again}
        />
      )}
      {dialog && p.signer && p.account && (
        <PaperTradeDialog key={dialog} startSide={dialog} initial={token} chain={chain} open onClose={() => setDialog(null)} account={p.account} trader={p.signer.address} signer={p.signer} onDone={(next) => void p.refresh(next, p.account)} />
      )}
    </Section>
  );
}
