"use client";

import { CandlestickChart, Coins, Layers, RotateCcw, Target, Wallet } from "lucide-react";
import { useState } from "react";
import { EmptyState, Section, StatTile } from "@/components/kit/kit";
import { PerpsWalletPicker } from "@/components/perps/PerpsWalletPicker";
import { Modal } from "@/components/kit/Modal";
import { MarkLoader } from "@/components/MarkLoader";
import { MarketList } from "@/components/perps/MarketPicker";
import { PerpOrderDialog } from "@/components/perps/PerpOrderDialog";
import { PerpTrades } from "@/components/perps/PerpTrades";
import { usePaperPerps } from "@/components/perps/usePaperPerps";
import { useFigure, useMoney } from "@/components/SettingsProvider";
import { PerpsSkeleton } from "@/components/skeletons";
import type { PerpMarket } from "@/lib/perps/markets.ts";
import { PAPER_PERPS_START } from "@/lib/perps/paper.ts";

const link = "inline-flex h-11 items-center px-1 text-sm font-bold underline underline-offset-4 hover:text-primary";
/**
 * Paper perps: longs and shorts with leverage on Hyperliquid's real markets, with paper USDC that Replay keeps. The account's equity, result, margin in use and what is free;
 * the open positions with their liquidation price, stop and take-profit; and the finished trades. A position starts from the market search (`searching`, from the search
 * button at the top of the screen): choosing a market opens the order for it.
 */
export function PerpsPanel({ searching, setSearching }: { searching: boolean; setSearching: (on: boolean) => void }) {
  const { account, markets, byName, failed, act, retry, wallet, wallets, chooseWallet } = usePaperPerps();
  const fmt = useMoney();
  const figure = useFigure();
  const [resetting, setResetting] = useState(false);
  /** The market an order is being opened for, once one is chosen from the search. */
  const [orderFor, setOrderFor] = useState<PerpMarket | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  if (!account) {
    if (!failed) return <PerpsSkeleton />;
    return (
      <Section title="Perps" icon={CandlestickChart}>
        <EmptyState icon={CandlestickChart} title="Your paper perps couldn't be read" action={<button type="button" onClick={retry} className={link}>Try again</button>}>
          Hyperliquid&apos;s prices may be unavailable for a moment. Check your connection, then try again.
        </EmptyState>
      </Section>
    );
  }

  const inPositions = account.positions.reduce((s, p) => s + p.margin + (p.unrealizedPnl ?? 0), 0);
  const tone = account.totalPnl > 0.005 ? "good" : account.totalPnl < -0.005 ? "bad" : undefined;

  const reset = async () => {
    setBusy(true);
    setError(null);
    const err = await act({ action: "reset" });
    setBusy(false);
    if (err) setError(err);
    else setResetting(false);
  };

  return (
    <div className="flex flex-col gap-6">
      <PerpsWalletPicker wallet={wallet} wallets={wallets} onChoose={chooseWallet} className="w-fit" />
      <div className="grid auto-rows-fr grid-cols-2 gap-3 lg:grid-cols-4">
        <StatTile icon={Wallet} label="Equity" value={figure(account.equity, "USD").main} />
        <StatTile icon={Target} label="P&L" value={`${account.totalPnl > 0.005 ? "+" : ""}${figure(account.totalPnl, "USD").main}`} tone={tone} hint={`${((account.totalPnl / PAPER_PERPS_START) * 100).toFixed(2)}% all time`} />
        <StatTile icon={Layers} label="Positions" value={figure(inPositions, "USD").main} hint={`${account.positions.length} open`} />
        <StatTile icon={Coins} label="Available" value={figure(account.balance, "USD").main} />
      </div>

      <PerpTrades
        account={account}
        markets={markets}
        byName={byName}
        act={act}
        empty={{ text: "Go long or short on crypto and stocks with paper money.", action: markets && <button type="button" onClick={() => setSearching(true)} className={link}>Open a position</button> }}
      />

      <div className="flex flex-wrap items-center justify-between gap-x-6 gap-y-3">
        <p className="max-w-md text-xs leading-relaxed text-muted-foreground">Paper money. Prices, fees and funding come from Hyperliquid.</p>
        {(account.positions.length > 0 || account.history.length > 0) && (
          <button type="button" onClick={() => setResetting(true)} className="inline-flex h-9 shrink-0 items-center gap-2 border border-destructive/50 px-4 text-sm font-bold text-destructive transition-colors hover:border-destructive hover:bg-destructive hover:text-white">
            <RotateCcw className="size-4" aria-hidden /> Reset account
          </button>
        )}
      </div>

      <Modal open={searching && !!markets} onClose={() => setSearching(false)} title="Search for a market or commodity" className="gap-4 sm:max-w-lg">
        <div className="border border-border">
          {markets && (
            <MarketList
              markets={markets}
              value={null}
              onPick={(m) => {
                setSearching(false);
                setOrderFor(m);
              }}
            />
          )}
        </div>
      </Modal>
      {orderFor && markets && <PerpOrderDialog key={orderFor.name} open onClose={() => setOrderFor(null)} markets={markets} balance={account.balance} act={act} initial={orderFor} positions={account.positions} />}
      <Modal open={resetting} onClose={() => !busy && setResetting(false)} title="Reset your paper perps" className="sm:max-w-md">
        <div className="flex flex-col gap-4">
          <p className="text-sm leading-relaxed text-muted-foreground">Closes every position, clears your history and sets your balance back to {fmt(PAPER_PERPS_START, "USD")}. This can&apos;t be undone.</p>
          {error && <p role="alert" className="border border-destructive/50 bg-destructive/10 px-3 py-2 text-sm font-bold">{error}</p>}
          <div className="flex flex-wrap items-center justify-end gap-3">
            <button type="button" onClick={() => setResetting(false)} disabled={busy} className={link}>Cancel</button>
            <button type="button" onClick={() => void reset()} disabled={busy} className="inline-flex h-11 items-center gap-2 border border-destructive bg-destructive px-6 text-sm font-bold text-white transition-opacity hover:opacity-90 disabled:opacity-50">
              {busy ? <MarkLoader className="size-4" /> : <RotateCcw className="size-4" aria-hidden />} Reset account
            </button>
          </div>
        </div>
      </Modal>
    </div>
  );
}
