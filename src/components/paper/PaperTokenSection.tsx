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
import { useMoney, useNativeUsd, useSettings } from "@/components/SettingsProvider";
import { useTokenBriefs } from "@/components/useTokenBriefs";
import { readTrade } from "@/lib/paper/link.ts";
import { positionCard, type PnlCardData } from "@/lib/pnlCard.ts";
import { paperPositions, priceInSol } from "@/lib/paper/positions.ts";
import { WSOL } from "@/lib/wallet/swap.ts";

/**
 * What a token's paper trading page has where the live page has "Your position": the paper position in this token, and Buy and Sell that open the paper trade dialog.
 * Live trading is the link on the left, where the live page has Paper trade. Without a paper account, the way to set one up replaces the buttons. An address with
 * `?trade=buy` (or sell) opens that dialog on arrival once the account is known.
 */
export function PaperTokenSection({ token, now }: { token: { mint: string; symbol: string; name: string; logo: string | null }; now: number }) {
  const p = usePaperAccount();
  const ratesSolUsd = useNativeUsd()("SOL");
  const fmtMoney = useMoney();
  const { settings } = useSettings();
  const [card, setCard] = useState<PnlCardData | null>(null);
  const briefs = useTokenBriefs([token.mint, WSOL]);
  const solUsd = briefs[WSOL]?.priceUsd ?? ratesSolUsd;
  const [dialog, setDialog] = useState<"buy" | "sell" | null>(null);
  const [sol, setSol] = useState<"buy" | "sell" | null>(null);
  const [auto, setAuto] = useState<"buy" | "sell" | null>(() => (typeof window === "undefined" ? null : readTrade(window.location.search)));

  const positions = useMemo(() => paperPositions((p.account?.lots ?? []).filter((l) => l.mint === token.mint), () => priceInSol(briefs[token.mint]?.priceUsd, solUsd)), [p.account, token.mint, briefs, solUsd]);

  const shareCard = positions[0] ? positionCard(positions[0], { symbol: token.symbol, name: token.name, logo: token.logo ?? briefs[token.mint]?.logo }, { paper: true, fmt: fmtMoney as never, hide: settings.hideBalances }) : null;

  /** Asks for a trade: with too little test SOL for the network fee, the Get test SOL dialog comes first. */
  const ask = useCallback((side: "buy" | "sell") => (p.lowFee ? setSol(side) : setDialog(side)), [p.lowFee]);

  // Arriving with ?trade=...: open that dialog once the account is known, then take the word out of the address.
  useEffect(() => {
    if (!auto || !p.replayChecked || p.reading) return;
    const id = setTimeout(() => {
      if (p.account) ask(auto);
      setAuto(null);
      window.history.replaceState(null, "", window.location.pathname);
    }, 0);
    return () => clearTimeout(id);
  }, [auto, p.replayChecked, p.reading, p.account, ask]);

  const live = (
    <Link href={`/token/${token.mint}`} className="mr-auto inline-flex h-9 items-center gap-2 border border-border px-3 text-sm font-bold transition-colors hover:border-primary/50">
      <Zap className="size-4 text-primary" aria-hidden /> Live trading
    </Link>
  );
  const ready = Boolean(p.signer && p.account);

  return (
    <Section title="Your paper position" icon={FlaskConical} action={positions.length > 0 ? <ShareButton onClick={() => setCard(shareCard)} disabled={!shareCard} /> : undefined}>
      <div className="px-4">
        {positions.length > 0 ? (
          <PositionRows positions={positions} now={now} hrefFor={(m) => `/paper/token/${m}`} />
        ) : (
          <p className="py-4 text-sm text-muted-foreground">{ready ? `You hold no ${token.symbol || "of this token"} in your paper account.` : "Set up your paper account to practice with this token."}</p>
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
        ) : (
          <Link href="/paper" className="inline-flex h-9 items-center gap-2 border border-primary bg-primary px-5 text-sm font-bold text-primary-foreground transition-opacity hover:opacity-90">
            <Wallet className="size-4" aria-hidden /> Set up paper trading
          </Link>
        )}
      </div>

      <PnlCardDialog card={card} onClose={() => setCard(null)} />
      {p.signer && p.account && (
        <TestSolDialog
          open={sol !== null}
          onClose={() => setSol(null)}
          signer={p.signer}
          balance={p.fee}
          needed={p.needed}
          opening={false}
          continueLabel={sol === "sell" ? "Sell" : "Buy"}
          onContinue={() => {
            const next = sol;
            setSol(null);
            if (next) setDialog(next);
          }}
          onGot={p.again}
        />
      )}
      {dialog && p.signer && p.account && (
        <PaperTradeDialog key={dialog} startSide={dialog} initial={token} open onClose={() => setDialog(null)} account={p.account} trader={p.signer.address} signer={p.signer} onDone={(next) => void p.refresh(next, p.account)} />
      )}
    </Section>
  );
}
