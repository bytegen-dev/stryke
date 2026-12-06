"use client";

import { PnlSwitch, usePnlLabel, usePnlView } from "@/components/PnlSwitch";
import { ArrowDownToLine, ArrowUpFromLine, BellRing, KeyRound, Landmark, Layers, Target, Trophy, Wallet } from "lucide-react";
import Link from "next/link";
import { HyperliquidIcon } from "@/components/BrandIcons";
import { useTranslations } from "next-intl";
import { useEffect, useRef, useState } from "react";
import { EmptyState, Section, StatTile } from "@/components/kit/kit";
import { Modal } from "@/components/kit/Modal";
import { MarkLoader } from "@/components/MarkLoader";
import { LiveDepositDialog, LiveWithdrawDialog } from "@/components/perps/LiveFundsDialogs";
import { MarketList } from "@/components/perps/MarketPicker";
import { PerpRulesDialog } from "@/components/perps/PerpRulesDialog";
import { usePerpAlerts } from "@/components/perps/perpAlertsStore";
import { PerpOrderDialog } from "@/components/perps/PerpOrderDialog";
import { PerpsWalletPicker } from "@/components/perps/PerpsWalletPicker";
import { PerpTrades } from "@/components/perps/PerpTrades";
import type { useLivePerps } from "@/components/perps/useLivePerps";
import { useFigure } from "@/components/SettingsProvider";
import { PerpsSkeleton } from "@/components/skeletons";
import type { PerpMarket } from "@/lib/perps/markets.ts";
import { winRateOf } from "@/lib/perps/paper.ts";
import { cn } from "@/lib/utils";
import { privyWalletName } from "@/lib/watch/name.ts";

const link = "inline-flex items-center text-sm font-bold underline underline-offset-4 hover:text-primary";
const quiet = "inline-flex h-10 items-center gap-2 border border-border px-3 text-sm font-bold transition-colors hover:border-primary/50 disabled:pointer-events-none disabled:opacity-50";

/**
 * Live perps on Hyperliquid for the chosen EVM wallet: until trading is on, the two steps to get there (deposit, then approve a trading key once); then the account's value,
 * result, margin in use and what is available, and the open positions and finished trades, with the same order, close and SL & TP dialogs as paper perps. A position
 * starts from the market search at the top of the screen (`searching`).
 */
export function LivePerpsPanel({ live, searching, setSearching }: { live: ReturnType<typeof useLivePerps>; searching: boolean; setSearching: (on: boolean) => void }) {
  const pnlLabel = usePnlLabel();
  const { account, ready, available, markets, byName, failed, note, clearNote, act, turnOn, withdraw, retry, wallet, wallets, chooseWallet, known } = live;
  const figure = useFigure();
  const [pnlView] = usePnlView();
  const [orderFor, setOrderFor] = useState<PerpMarket | null>(null);
  // "/perps?market=ETH" (from a token's page) opens the order for that market once, when the markets are in.
  const linked = useRef(false);
  useEffect(() => {
    if (linked.current || !ready || !markets) return;
    linked.current = true;
    const name = new URLSearchParams(window.location.search).get("market");
    if (!name) return;
    window.history.replaceState(null, "", window.location.pathname);
    const found = markets.find((x) => x.name === name);
    if (found) setTimeout(() => setOrderFor(found), 0);
  }, [ready, markets]);
  const [depositing, setDepositing] = useState(false);
  const [withdrawing, setWithdrawing] = useState(false);
  const [ruling, setRuling] = useState(false);
  const alertsOn = usePerpAlerts("live").on;
  const [turning, setTurning] = useState(false);
  const [error, setError] = useState<string | null>(null);

  if (!known) return <PerpsSkeleton />;
  if (!wallet) {
    return (
      <Section title="Perps" icon={HyperliquidIcon}>
        <EmptyState icon={Wallet} title="Perps trade from an EVM wallet" action={<Link href="/account" className={link}>Make one on Account</Link>}>
          Your login has no EVM wallet yet. Make one, then deposit USDC to it on Arbitrum.
        </EmptyState>
      </Section>
    );
  }
  if (!account) {
    if (!failed) return <PerpsSkeleton />;
    return (
      <Section title="Perps" icon={HyperliquidIcon}>
        <EmptyState icon={HyperliquidIcon} title="Your Hyperliquid account couldn't be read" action={<button type="button" onClick={retry} className={link}>Try again</button>}>
          Hyperliquid may be unavailable for a moment. Check your connection, then try again.
        </EmptyState>
      </Section>
    );
  }

  const label = privyWalletName("EVM", wallets.indexOf(wallet) + 1);
  const funded = account.accountValue > 0;
  const inPositions = account.positions.reduce((s, p) => s + p.margin + (p.unrealizedPnl ?? 0), 0);
  const { wins, total, rate: winRate } = winRateOf(account.history);
  /** The whole result: what finished trades made after fees (from the fills Hyperliquid returns) and what open positions show now. */
  const realized = account.history.reduce((s, t) => s + t.pnl, 0);
  const unrealized = account.totalPnl;
  const shown = pnlView === "unrealized" ? unrealized : realized + unrealized;
  const other = realized;
  const tone = shown > 0.005 ? "good" : shown < -0.005 ? "bad" : undefined;

  const start = async () => {
    setTurning(true);
    setError(null);
    const err = await turnOn();
    setTurning(false);
    if (err) setError(err);
  };

  return (
    <div className="flex flex-col gap-6">
      <div className="flex items-center justify-between gap-3">
        <PerpsWalletPicker wallet={wallet} wallets={wallets} onChoose={chooseWallet} label="Wallet that trades perps" note="Each wallet has its own Hyperliquid account." className="w-fit min-w-0" />
        <div className="flex shrink-0 items-center gap-2">
          <button type="button" onClick={() => setRuling(true)} aria-label={`Rules, alerts ${alertsOn ? "on" : "off"}`} className={quiet}>
            <BellRing className={cn("size-4", alertsOn && "text-primary")} aria-hidden /> <span className="hidden sm:inline">Rules</span>
          </button>
          <button type="button" onClick={() => setDepositing(true)} aria-label="Deposit" className={quiet}>
            <ArrowDownToLine className="size-4" aria-hidden /> <span className="hidden sm:inline">Deposit</span>
          </button>
          <button type="button" onClick={() => setWithdrawing(true)} disabled={!(account.withdrawable > 1)} aria-label="Withdraw" className={quiet}>
            <ArrowUpFromLine className="size-4" aria-hidden /> <span className="hidden sm:inline">Withdraw</span>
          </button>
        </div>
      </div>

      <div className="grid auto-rows-fr grid-cols-2 gap-3 lg:grid-cols-4">
        <StatTile icon={Wallet} label="Portfolio" value={figure(account.accountValue, "USD").main} hint={`${figure(account.withdrawable, "USD").main} available`} />
        <StatTile icon={Target} label={pnlLabel(pnlView)} action={<PnlSwitch />} value={`${shown > 0.005 ? "+" : ""}${figure(shown, "USD").main}`} tone={tone} hint={`${other > 0.005 ? "+" : ""}${figure(other, "USD").main} realized`} />
        <StatTile icon={Layers} label="Positions" value={figure(inPositions, "USD").main} hint={`${account.positions.length} open`} />
        <StatTile
          icon={Trophy}
          label="Win rate"
          value={winRate === null ? "n/a" : `${Math.round(winRate * 100)}%`}
          tone={winRate === null ? undefined : winRate >= 0.5 ? "good" : "bad"}
          hint={winRate === null ? "No trades finished" : `${wins} of ${total} finished ${total === 1 ? "trade" : "trades"} made money`}
        />
      </div>

      {!ready && (
        <Section title="Get set up" icon={KeyRound}>
          {!available ? (
            <p className="px-4 py-4 text-sm text-muted-foreground">Trading isn&apos;t available right now. You can still see your account here.</p>
          ) : (
            <ol className="flex flex-col">
              <Step n={1} done={funded} icon={Landmark} title="Deposit USDC" action={!funded && <button type="button" onClick={() => setDepositing(true)} className={link}>Deposit</button>}>
                {funded ? "Your Hyperliquid account has money in it." : "Send USDC on Arbitrum from this wallet to Hyperliquid. It arrives in about a minute."}
              </Step>
              <Step
                n={2}
                done={false}
                icon={KeyRound}
                title="Turn on trading"
                action={
                  <button type="button" onClick={() => void start()} disabled={!funded || turning} className="cut-btn cut-btn-solid inline-flex h-10 shrink-0 items-center gap-2 px-5 text-sm font-bold disabled:opacity-50">
                    {turning && <MarkLoader className="size-4" />} {turning ? "Waiting for your wallet" : "Turn on trading"}
                  </button>
                }
              >
                Your wallet signs once to let Stryke place orders for it. It can open and close positions, never withdraw.
              </Step>
            </ol>
          )}
          <p className="px-4 pb-4 text-sm text-muted-foreground">
            Want to practice first? <Link href="/demo?tab=perps" className="font-bold whitespace-nowrap text-primary underline underline-offset-4 hover:text-primary/80">Try perps in the demo</Link>
          </p>
          {error && <p role="alert" className="mx-4 mb-4 border border-destructive/50 bg-destructive/10 px-3 py-2 text-sm font-bold">{error}</p>}
        </Section>
      )}

      {note && (
        <p role="status" className="flex flex-wrap items-center justify-between gap-3 border border-border bg-secondary px-4 py-3 text-sm">
          {note}
          <button type="button" onClick={clearNote} className={link}>Dismiss</button>
        </p>
      )}

      <PerpTrades
        account={account}
        markets={ready ? markets : null}
        byName={byName}
        act={act}
        linkMarkets={false}
        empty={{
          text: ready ? "Go long or short on crypto with leverage." : "Positions you open show here.",
          action: ready && markets && <button type="button" onClick={() => setSearching(true)} className={link}>Open a position</button>,
        }}
      />

      <p className="max-w-xl text-xs leading-relaxed text-muted-foreground">Real money, on Hyperliquid. Each position has its own margin: it is the most that position can lose.</p>

      <Modal open={searching && ready && !!markets} onClose={() => setSearching(false)} title="Search for a market" className="gap-4 sm:max-w-lg">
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
      {orderFor && markets && <PerpOrderDialog key={orderFor.name} open onClose={() => setOrderFor(null)} markets={markets} balance={account.withdrawable} act={act} initial={orderFor} positions={account.positions} />}
      <PerpRulesDialog scope="live" open={ruling} onClose={() => setRuling(false)} />
      {depositing && <LiveDepositDialog open onClose={() => setDepositing(false)} wallet={wallet} label={label} />}
      {withdrawing && <LiveWithdrawDialog open onClose={() => setWithdrawing(false)} available={account.withdrawable} label={label} withdraw={withdraw} />}
    </div>
  );
}

/** One step of getting set up: its number (a tick once done), what it is, one sentence, and what to do. */
function Step({ n, done, icon: Icon, title, action, children }: { n: number; done: boolean; icon: typeof Wallet; title: string; action?: React.ReactNode; children: React.ReactNode }) {
  return (
    <li className="flex flex-wrap items-center gap-x-4 gap-y-3 border-b border-border/60 px-4 py-4 last:border-b-0">
      <span className={cn("grid size-9 shrink-0 place-items-center border text-sm font-bold tabular-nums", done ? "border-primary bg-primary/10 text-primary" : "border-border text-muted-foreground")} aria-hidden>
        {done ? <Icon className="size-4" /> : n}
      </span>
      <span className="flex min-w-0 flex-1 flex-col gap-0.5">
        <strong className="text-sm">{done ? `${title}: done` : title}</strong>
        <span className="text-sm text-muted-foreground text-pretty">{children}</span>
      </span>
      {/* On a phone the action has its own line under the words, lined up with them, so neither is squeezed. */}
      {action && <span className="flex basis-full pl-[52px] sm:basis-auto sm:pl-0">{action}</span>}
    </li>
  );
}
