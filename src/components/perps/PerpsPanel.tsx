"use client";

import { useRouter } from "next/navigation";
import { paperPerpHref } from "@/lib/paper/link.ts";
import { PnlSwitch, usePnlLabel, usePnlView } from "@/components/PnlSwitch";
import { CandlestickChart, Layers, RotateCcw, Target, Trophy, Users, Wallet } from "lucide-react";
import { useTranslations } from "next-intl";
import { useState } from "react";
import { EmptyState, Section, StatTile } from "@/components/kit/kit";
import { Modal } from "@/components/kit/Modal";
import { MarkLoader } from "@/components/MarkLoader";
import { DemoFooter } from "@/components/paper/DemoFooter";
import { WalletChoice } from "@/components/paper/WalletChoice";
import { CopyTrading } from "@/components/perps/CopyTrading";
import { JupiterTraders } from "@/components/perps/JupiterTraders";
import { MarketList } from "@/components/perps/MarketPicker";
import { PerpOrderDialog } from "@/components/perps/PerpOrderDialog";
import { TestSolNotice } from "@/components/perps/TestSolNotice";
import { PerpTrades } from "@/components/perps/PerpTrades";
import { usePaperPerps } from "@/components/perps/usePaperPerps";
import { useJupiterDemo } from "@/components/perps/useJupiterDemo";
import { PerpAlertsCheck } from "@/components/perps/PerpAlertsHost";
import { usePerpAlerts } from "@/components/perps/perpAlertsStore";
import { StrikeLive } from "@/components/perps/StrikeLive";
import { usePerpProvider } from "@/components/perps/usePerpProvider";
import { useFigure, useMoney } from "@/components/SettingsProvider";
import { PerpsSkeleton } from "@/components/skeletons";
import type { PerpMarket } from "@/lib/perps/markets.ts";
import type { Trader } from "@/lib/perps/traders.ts";
import { netPnl, PAPER_PERPS_START, winRateOf } from "@/lib/perps/paper.ts";

const link = "inline-flex h-11 items-center px-1 text-sm font-bold underline underline-offset-4 hover:text-primary";
/**
 * Paper perps: longs and shorts with leverage on Hyperliquid's real markets, with paper USDC that Replay keeps. The account's equity, result, margin in use and what is free;
 * the open positions with their liquidation price, stop and take-profit; and the finished trades. A position starts from the market search (`searching`, from the search
 * button at the top of the screen): choosing a market opens the order for it.
 */
type Source = ReturnType<typeof usePaperPerps>;

/** The demo perps of the chosen provider: Jupiter's, kept on the server, or Hyperliquid's, on the wallet's demo account. */
export function PerpsPanel(props: { searching: boolean; setSearching: (on: boolean) => void }) {
  const { provider } = usePerpProvider();
  if (provider === "strike") return <StrikeLive net="testnet" />;
  const venue = provider === "jupiter" || provider === "phoenix" ? provider : "hyperliquid";
  return <VenuePanel {...props} venue={venue} />;
}

/** One balance for every provider: the demo account on the chain, priced by the chosen provider. Jupiter's copied trades stay on the server, in a section of their own. */
function VenuePanel(props: { searching: boolean; setSearching: (on: boolean) => void; venue: "hyperliquid" | "jupiter" | "phoenix" }) {
  const source = usePaperPerps(props.venue);
  return (
    <div className="flex flex-col gap-6">
      <PerpsView searching={props.searching} setSearching={props.setSearching} source={source} jupiter={props.venue === "jupiter"} venue={props.venue} />
      {props.venue === "jupiter" && <CopiedTrades />}
    </div>
  );
}

/** What copying a Jupiter trader has opened: kept on the server (not on the chain), so it is shown apart from the on-chain account. Nothing shows until there is a copy. */
function CopiedTrades() {
  const t = useTranslations("perps");
  const source = useJupiterDemo() as unknown as Source;
  const { account, markets, byName, act } = source;
  if (!account || (account.positions.length === 0 && account.history.length === 0)) return null;
  return (
    <Section title={t("copiedTrades")} icon={Users} info={t("copiedTradesText")}>
      <PerpTrades account={account} markets={markets} byName={byName} act={act} provider="jupiter" empty={{ text: t("emptyDemo") }} />
    </Section>
  );
}

function PerpsView({ searching, setSearching, source, jupiter = false, venue = "hyperliquid" }: { searching: boolean; setSearching: (on: boolean) => void; source: Source; jupiter?: boolean; venue?: "hyperliquid" | "jupiter" | "phoenix" }) {
  const tp = useTranslations("position");
  const t = useTranslations("perps");
  const c = useTranslations("common");
  const pnlLabel = usePnlLabel();
  const { account, markets, byName, failed, act, retry, needsWallet, opened } = source;
  const fmt = useMoney();
  const figure = useFigure();
  const [resetting, setResetting] = useState(false);
  const alerts = usePerpAlerts("jupDemo");
  const [pnlView] = usePnlView();
  /** Set while the wallet is being chosen, from "Use another wallet". */
  const [choosing, setChoosing] = useState(false);
  /** The market an order is being opened for, once one is chosen from the search. */
  const router = useRouter();
  const [orderFor, setOrderFor] = useState<PerpMarket | null>(null);
  /** A trader found in search, whose details open at once. */
  const [picked, setPicked] = useState<Trader | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  if (needsWallet || choosing) return <WalletChoice hasSigner={!needsWallet} onDone={() => setChoosing(false)} />;
  if (!account) {
    if (!failed) return <PerpsSkeleton search={false} />;
    return (
      <Section title={t("title")} icon={CandlestickChart}>
        <EmptyState icon={CandlestickChart} title={t("demoUnread")} action={<button type="button" onClick={retry} className={link}>{c("tryAgain")}</button>}>
          {t("pricesUnread")}
        </EmptyState>
      </Section>
    );
  }

  const inPositions = account.positions.reduce((s, p) => s + p.margin + (p.unrealizedPnl ?? 0), 0);
  const { wins, total, rate: winRate } = winRateOf(account.history);
  // Net of fees, as the trades list shows each position: a position opened at 50x is already down its opening and closing fees.
  const unrealized = account.positions.reduce((s, p) => s + (netPnl(p) ?? p.unrealizedPnl ?? 0), 0);
  const shown = pnlView === "unrealized" ? unrealized : account.totalPnl;
  const tone = shown > 0.005 ? "good" : shown < -0.005 ? "bad" : undefined;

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
      <TestSolNotice />
      {jupiter && alerts.on && <PerpAlertsCheck scope="jupDemo" account={account} />}
      <div className="grid auto-rows-fr grid-cols-2 gap-3 lg:grid-cols-4">
        <StatTile icon={Wallet} label={t("perpsBalance")} value={figure(account.balance, "USD").main} hint={t("cashFor")} />
        <StatTile icon={Target} label={tp("perpsPnl", { label: pnlLabel(pnlView) })} action={<PnlSwitch />} value={`${shown > 0.005 ? "+" : ""}${figure(shown, "USD").main}`} tone={tone} hint={t(pnlView === "unrealized" ? "pctOpen" : "pctAll", { pct: ((shown / PAPER_PERPS_START) * 100).toFixed(2) })} />
        <StatTile icon={Layers} label={t("positions")} value={figure(inPositions, "USD").main} hint={t("openCount", { count: account.positions.length })} />
        <StatTile
          icon={Trophy}
          label={t("winRate")}
          value={winRate === null ? "n/a" : `${Math.round(winRate * 100)}%`}
          tone={winRate === null ? undefined : winRate >= 0.5 ? "good" : "bad"}
          hint={winRate === null ? t("noneFinished") : t("winsOf", { wins, total })}
        />
      </div>

      <PerpTrades
        account={account}
        markets={markets}
        byName={byName}
        act={act}
        empty={{ text: t("emptyDemo"), action: markets && <button type="button" onClick={() => setSearching(true)} className={link}>{t("openPosition")}</button> }}
      />

      {/* The traders listed are Hyperliquid's: Jupiter has its own once they are read from the chain. */}
      {jupiter ? <JupiterTraders copy /> : venue === "phoenix" ? null : <CopyTrading mode="demo" openTrader={picked} onTraderClosed={() => setPicked(null)} />}

      <DemoFooter exportable={!jupiter} noWallet={false} liveHref="/perps" address={account.address ?? ""} opened={opened} tradeCount={account.tradeCount ?? 0n} onChooseWallet={() => setChoosing(true)} onReset={account.positions.length > 0 || account.history.length > 0 ? () => setResetting(true) : undefined} />

      <Modal open={searching && !!markets} onClose={() => setSearching(false)} title={t("searchBoth")} className="gap-4 sm:max-w-lg">
        <div className="border border-border">
          {markets && (
            <MarketList
              markets={markets}
              value={null}
              onPickTrader={(tr) => {
                setSearching(false);
                setPicked(tr);
              }}
              onPick={(m) => {
                // A market found in search opens its page, to look at before trading; the order dialog is opened from there.
                setSearching(false);
                router.push(paperPerpHref(m.name));
              }}
            />
          )}
        </div>
      </Modal>
      {orderFor && markets && <PerpOrderDialog chartHref={paperPerpHref} key={orderFor.name} open onClose={() => setOrderFor(null)} markets={markets} balance={account.balance} act={act} initial={orderFor} positions={account.positions} />}
      <Modal open={resetting} onClose={() => !busy && setResetting(false)} title={t("resetTitle")} className="sm:max-w-md">
        <div className="flex flex-col gap-4">
          <p className="text-sm leading-relaxed text-muted-foreground">{t("resetText", { amount: fmt(PAPER_PERPS_START, "USD") })}</p>
          {error && <p role="alert" className="border border-destructive/50 bg-destructive/10 px-3 py-2 text-sm font-bold">{error}</p>}
          <div className="flex flex-wrap items-center justify-end gap-3">
            <button type="button" onClick={() => setResetting(false)} disabled={busy} className={link}>{c("cancel")}</button>
            <button type="button" onClick={() => void reset()} disabled={busy} className="inline-flex h-11 items-center gap-2 border border-destructive bg-destructive px-6 text-sm font-bold text-white transition-opacity hover:opacity-90 disabled:opacity-50">
              {busy ? <MarkLoader className="size-4" /> : <RotateCcw className="size-4" aria-hidden />} {t("resetAccount")}
            </button>
          </div>
        </div>
      </Modal>
    </div>
  );
}
