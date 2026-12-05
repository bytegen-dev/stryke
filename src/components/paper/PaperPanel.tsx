"use client";

import { ArrowLeftRight, Check, Coins, Copy, EyeOff, FlaskConical, History, Layers, LogOut, MoreHorizontal, RotateCcw, Target, Wallet } from "lucide-react";
import { useRouter } from "next/navigation";
import { useCallback, useEffect, useMemo, useState } from "react";
import { EmptyState, Section, StatTile } from "@/components/kit/kit";
import { Modal } from "@/components/kit/Modal";
import { MarkLoader } from "@/components/MarkLoader";
import { ConnectSigner } from "@/components/paper/ConnectSigner";
import { ReplayWalletPrompt } from "@/components/paper/ReplayWalletPrompt";
import { useMe } from "@/components/useMe";
import { privyEnabled } from "@/lib/privy/client.ts";
import { PaperHistoryRows } from "@/components/paper/PaperHistoryRows";
import { PnlCardDialog, ShareButton } from "@/components/PnlCardDialog";
import { TestSolDialog } from "@/components/paper/TestSolDialog";
import { PaperTradeDialog, type Chosen } from "@/components/paper/PaperTradeDialog";
import { TrendingTile } from "@/components/paper/TrendingTile";
import { usePaperAccount } from "@/components/paper/usePaperAccount";
import { useDemoBriefs } from "@/components/paper/useDemoBriefs";
import { PositionRows } from "@/components/PositionRows";
import { Skeleton } from "@/components/ui/skeleton";
import { useFigure, useSettings } from "@/components/SettingsProvider";
import { SyncButton } from "@/components/SyncButton";
import { PaperSkeleton } from "@/components/skeletons";
import { Popover, PopoverContent, PopoverTrigger } from "@/components/ui/popover";
import type { TokenBrief } from "@/lib/tokens/batch.ts";
import { readPaperAccount, waitForChange } from "@/lib/paper/account";
import { closedPaperTrades, fetchPaperHistory, type ClosedPaperTrade, type DemoHistory } from "@/lib/paper/history.ts";
import { positionCard, type PnlCardData } from "@/lib/pnlCard.ts";
import { paperTokenHref } from "@/lib/paper/link.ts";
import { paperError } from "@/lib/paper/messages.ts";
import { paperPositions, unopenedAccount, type PaperAccountView } from "@/lib/paper/positions.ts";
import { STARTING_USD, usd } from "@/lib/paper/program.ts";
import { PAPER_CHAIN, buildResetTx } from "@/lib/paper/tx";
import type { ChainId } from "@/lib/chain/chains.ts";
import { shortMint } from "@/lib/format.ts";
import { cn } from "@/lib/utils";

const START = `$${STARTING_USD.toLocaleString("en-US")}`;
const link = "inline-flex h-11 items-center px-1 text-sm font-bold underline underline-offset-4 hover:text-primary";
/** The positions the person hid from the list, kept in this browser. */
const HIDDEN_KEY = "replay:paper-hidden";

/**
 * The Spot tab of the Demo screen: the wallet's demo account (one per wallet, $10,000 for spot and perps together), its holdings and finished trades, and buying and selling
 * at real prices without risking anything. The account is opened by the first trade, in the same approval.
 */
export function PaperPanel() {
  const p = usePaperAccount();
  const router = useRouter();
  const me = useMe();
  // Signed in with email or Google, so there should be a Stryke wallet; when there is none, the person is offered the sign-in that brings it back.
  const viaPrivy = privyEnabled() && Boolean(me?.account.login);
  const { signer, isReplayWallet, hasReplayWallet, disconnect, replayChecked, fee, needed, lowFee, reading, refresh } = p;
  const opened = Boolean(p.account);
  const account = p.account ?? (signer ? unopenedAccount(signer.address) : null);
  const figure = useFigure();
  const { settings } = useSettings();
  const [dialog, setDialog] = useState<"buy" | "sell" | "reset" | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [now, setNow] = useState(() => Math.floor(Date.now() / 1000));
  useEffect(() => {
    const id = setInterval(() => setNow(Math.floor(Date.now() / 1000)), 60_000);
    return () => clearInterval(id);
  }, []);
  const [choosing, setChoosing] = useState(false);
  /** The token the Buy dialog starts from, when it was opened from the trending card or a position's menu. */
  const [startWith, setStartWith] = useState<Chosen | null>(null);
  /** Set while the Get test SOL dialog is up, with what to carry on with once the wallet has enough. */
  const [sol, setSol] = useState<"buy" | "sell" | "reset" | null>(null);
  /** The positions the person hid from the list. They are still in the account, and still counted in the totals. */
  const [hidden, setHidden] = useState<string[]>([]);
  const [showHidden, setShowHidden] = useState(false);
  const [menu, setMenu] = useState<string | null>(null);
  /** The section shows the open positions, or the trades made. */
  const [view, setView] = useState<"positions" | "history">("positions");
  /** The P&L card being shown, when one is. */
  const [card, setCard] = useState<PnlCardData | null>(null);
  /** The account's history (trades, perp closes and resets), read from the chain when the account changes. */
  const [history, setHistory] = useState<{ key: string; read: DemoHistory | null; failed: boolean } | null>(null);
  const [historyTries, setHistoryTries] = useState(0);
  const historyKey = account ? `${account.address}:${account.tradeCount}:${account.resetCount}` : null;
  const lastReset = history?.read?.resets.length ? Math.max(...history.read.resets) : -1;
  const sinceReset = useMemo(() => (history?.read ? history.read.trades.filter((t) => t.order > lastReset) : null), [history, lastReset]);
  const finished = useMemo(() => (sinceReset ? closedPaperTrades(sinceReset) : null), [sinceReset]);
  useEffect(() => {
    if (!opened || !account || !historyKey) return;
    let alive = true;
    void fetchPaperHistory(account.address, signer?.address ?? "").then(
      (read) => alive && setHistory({ key: historyKey, read, failed: false }),
      () => alive && setHistory({ key: historyKey, read: null, failed: true }),
    );
    return () => {
      alive = false;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps -- it runs when the trade count or resets change, not for each new read of the account
  }, [opened, historyKey, historyTries, signer?.address]);
  const [copied, setCopied] = useState(false);
  useEffect(() => {
    const id = setTimeout(() => {
      try {
        const v = JSON.parse(localStorage.getItem(HIDDEN_KEY) ?? "[]") as unknown;
        if (Array.isArray(v)) setHidden(v.filter((x): x is string => typeof x === "string"));
      } catch {
        /* nothing hidden */
      }
    }, 0);
    return () => clearTimeout(id);
  }, []);
  const hide = (mint: string, on: boolean) => {
    const next = on ? [...new Set([...hidden, mint])] : hidden.filter((m) => m !== mint);
    setHidden(next);
    try {
      localStorage.setItem(HIDDEN_KEY, JSON.stringify(next));
    } catch {
      /* hidden for now */
    }
  };

  const held = useMemo(() => (account?.holdings ?? []).map((h) => ({ mint: h.mint, chain: h.chain })), [account]);
  const briefs = useDemoBriefs(useMemo(() => [...held, ...(finished ?? []).map((t) => ({ mint: t.mint, chain: t.chain }))], [held, finished]));
  const chainOf = useMemo(() => new Map<string, ChainId>(held.map((h) => [h.mint, h.chain])), [held]);
  const positions = useMemo(() => paperPositions(account?.holdings ?? [], (m) => briefs[m]?.priceUsd ?? null), [account, briefs]);
  const pricing = held.length > 0 && !held.some((h) => briefs[h.mint]);
  const shown = showHidden ? positions : positions.filter((x) => !hidden.includes(x.mint));
  const hiddenOut = positions.length - shown.length;
  // Finished trades are hidden one by one, by the sell's signature (kept in the same list as hidden tokens).
  const shownFinished = (finished ?? []).filter((t) => showHidden || !hidden.includes(t.signature));
  const hiddenFinished = (finished?.length ?? 0) - shownFinished.length;

  const balance = account ? usd(account.balance) : 0;
  const inPositions = positions.reduce((n, x) => n + (x.value ?? 0), 0);
  // What spot made since the last reset: the gains and losses of what was sold, and of what is held now.
  const realized = (sinceReset ?? []).reduce((n, t) => n + usd(t.pnl), 0);
  const result = realized + positions.reduce((n, x) => n + (x.value === null ? 0 : x.value - x.cost), 0);
  const perpsOpen = account?.perps.length ?? 0;

  /** Sends one transaction on the test network and waits for the account to show it. When it does not show, it says so rather than carrying on as if it had. */
  const send = useCallback(
    async (build: (trader: string) => Promise<Uint8Array>, changed: (a: PaperAccountView | null) => boolean) => {
      if (!signer) return;
      setBusy(true);
      setError(null);
      try {
        await signer.signAndSendTransaction(await build(signer.address), { chain: PAPER_CHAIN });
        const next = await waitForChange(signer.address, changed);
        await refresh(next);
        if (changed(next)) setDialog(null);
        else setError("It was sent, but your account hasn't updated yet. Check again in a moment.");
      } catch (e) {
        setError(paperError(e));
      } finally {
        setBusy(false);
      }
    },
    [signer, refresh],
  );

  // Not "connect a wallet" until it is known that there is none to use: on a reload the Stryke wallet is found a moment after the page.
  if (!signer && !replayChecked) return <PaperSkeleton />;
  if (!signer || choosing) {
    return (
      <Section title="Demo account" icon={FlaskConical}>
        <EmptyState
          icon={Wallet}
          title={signer ? "Choose a wallet" : viaPrivy ? "Use your Stryke wallet to practice" : "Connect a wallet to practice"}
          action={
            <div className="flex w-full flex-col items-center gap-3">
              {!signer && viaPrivy && <ReplayWalletPrompt />}
              <ConnectSigner onConnected={() => setChoosing(false)} quietWhenEmpty={!signer && viaPrivy} />
              {signer && <button type="button" onClick={() => setChoosing(false)} className="text-xs text-muted-foreground underline underline-offset-4 hover:text-foreground">Keep using {isReplayWallet ? "your Stryke wallet" : "this wallet"}</button>}
            </div>
          }
        >
          {!signer && viaPrivy ? `You signed in with email or Google, but this browser has lost the login that unlocks your Stryke wallet. Sign in again to use it. Your demo account starts with ${START}, and every trade is approved in that wallet.` : `Your demo account belongs to the wallet you connect. It starts with ${START} for spot and perps, and every trade is approved in that wallet. The wallet needs a little test SOL, which you can get here.`}
        </EmptyState>
      </Section>
    );
  }
  if (reading || !account) return <PaperSkeleton />;
  if (p.failed) {
    return (
      <Section title="Demo account" icon={FlaskConical}>
        <EmptyState icon={FlaskConical} title="Your demo account couldn't be read" action={<button type="button" onClick={p.retry} className={link}>Try again</button>}>
          Check your connection, then try again.
        </EmptyState>
      </Section>
    );
  }

  // Which wallet is signing, and how to change it.
  const walletLine = (
    <>
      {isReplayWallet ? "Your Stryke wallet" : "Your connected wallet"} ·{" "}
      <button type="button" onClick={() => setChoosing(true)} className="underline underline-offset-4 hover:text-foreground">Use another wallet</button>
      {!isReplayWallet && hasReplayWallet && (
        <>
          {" "}·{" "}
          <button type="button" onClick={disconnect} className="underline underline-offset-4 hover:text-foreground">Use your Stryke wallet</button>
        </>
      )}
    </>
  );

  /** Carries on with what was asked, once the wallet has what it needs. */
  const run = (next: "buy" | "sell" | "reset") => setDialog(next);
  /** Asks for something that costs a network fee. When the wallet has too little test SOL, the Get test SOL dialog comes first. */
  const ask = (next: "buy" | "sell" | "reset") => (lowFee ? setSol(next) : run(next));
  const solDialog = (
    <TestSolDialog
      open={sol !== null}
      onClose={() => setSol(null)}
      signer={signer}
      balance={fee}
      needed={needed}
      opening={!opened}
      continueLabel={{ buy: "Buy", sell: "Sell", reset: "Reset account" }[sol ?? "buy"]}
      onContinue={() => {
        const next = sol;
        setSol(null);
        if (next) run(next);
      }}
      onGot={p.again}
    />
  );

  /** The card for an open position, or null when it has no cost or no price to measure a gain by. */
  const cardFor = (mint: string): PnlCardData | null => {
    const pos = positions.find((x) => x.mint === mint);
    return pos ? positionCard(pos, briefs[mint], { paper: true, hide: settings.hideBalances }) : null;
  };
  /** The card for a finished trade in the history. */
  const cardForTrade = (t: ClosedPaperTrade, rowBrief?: TokenBrief): PnlCardData | null => {
    if (t.pct === null || !Number.isFinite(t.pct)) return null;
    const brief = rowBrief ?? briefs[t.mint];
    return { symbol: brief?.symbol || t.mint.slice(0, 4), name: brief?.name || "", mint: t.mint, logo: brief?.logo ?? null, kind: "closed", paper: true, pct: t.pct, put: settings.hideBalances ? null : usd(t.invested), worth: settings.hideBalances ? null : usd(t.received), unit: "USD", openedAt: t.openedAt, closedAt: t.closedAt };
  };

  const rowMenu = (x: { mint: string }) => {
    const brief = briefs[x.mint];
    const isHidden = hidden.includes(x.mint);
    const item = "flex h-10 w-full items-center gap-2.5 px-2.5 text-left text-sm font-bold transition-colors hover:bg-secondary";
    return (
      <Popover open={menu === x.mint} onOpenChange={(o) => setMenu(o ? x.mint : null)}>
        <PopoverTrigger asChild>
          <button type="button" aria-label={`Actions for ${brief?.symbol || shortMint(x.mint)}`} className="grid size-9 shrink-0 place-items-center border border-border text-muted-foreground transition-colors hover:border-primary/50 hover:text-foreground">
            <MoreHorizontal className="size-4" aria-hidden />
          </button>
        </PopoverTrigger>
        <PopoverContent align="end" className="w-44 gap-0 rounded-none border border-border bg-card p-1 shadow-none ring-0">
          <button
            type="button"
            onClick={() => {
              setMenu(null);
              setStartWith({ mint: x.mint, symbol: brief?.symbol ?? "", name: brief?.name ?? "", logo: brief?.logo ?? null });
              ask("buy");
            }}
            className={item}
          >
            <ArrowLeftRight className="size-4 shrink-0" aria-hidden /> Trade
          </button>
          <button
            type="button"
            onClick={() => {
              setMenu(null);
              setStartWith({ mint: x.mint, symbol: brief?.symbol ?? "", name: brief?.name ?? "", logo: brief?.logo ?? null });
              ask("sell");
            }}
            className={item}
          >
            <LogOut className="size-4 shrink-0" aria-hidden /> Sell
          </button>
          <button type="button" onClick={() => { setMenu(null); hide(x.mint, !isHidden); }} className={item}>
            <EyeOff className="size-4 shrink-0" aria-hidden /> {isHidden ? "Show" : "Hide"}
          </button>
        </PopoverContent>
      </Popover>
    );
  };
  /** A position's menu, then its Share P&L beside it. */
  const rowActions = (x: { mint: string }) => (
    <span className="flex items-center gap-2">
      {rowMenu(x)}
      <ShareButton disabled={!cardFor(x.mint)} onClick={() => setCard(cardFor(x.mint))} />
    </span>
  );

  return (
    <div className="flex flex-col gap-6">
      <div className="grid auto-rows-fr grid-cols-2 gap-3 lg:grid-cols-4">
        <StatTile icon={Wallet} label="Demo balance" value={figure(balance, "USD").main} hint={perpsOpen > 0 ? `Shared with ${perpsOpen} perp${perpsOpen === 1 ? "" : "s"}` : "For spot and perps"} />
        <StatTile icon={Target} label="Spot P&L" value={`${result > 0.005 ? "+" : ""}${figure(result, "USD").main}`} loading={pricing || (opened && !history)} tone={result > 0.005 ? "good" : result < -0.005 ? "bad" : undefined} hint={`${((result / STARTING_USD) * 100).toFixed(2)}% all time`} />
        <StatTile
          icon={Coins}
          label="Holdings"
          value={figure(inPositions, "USD").main}
          loading={pricing}
          hint={`${positions.length} open`}
          corner={<SyncButton onSync={async () => void (await refresh(await readPaperAccount(signer.address), p.account))} />}
        />
        <TrendingTile
          onTrade={(token) => {
            setStartWith(token);
            ask("buy");
          }}
        />
      </div>

      <Section
        title="Trades"
        icon={ArrowLeftRight}
        action={
          <div className="flex items-center gap-2">
            {/* Positions or history: the same section shows either. */}
            <div role="tablist" aria-label="Positions or history" className="flex items-center border border-border">
              {(["positions", "history"] as const).map((v) => (
                <button key={v} type="button" role="tab" aria-selected={view === v} onClick={() => setView(v)} className={cn("inline-flex h-9 items-center gap-2 px-3 text-sm font-bold transition-colors", view === v ? "bg-primary text-primary-foreground" : "text-muted-foreground hover:text-foreground")}>
                  {v === "positions" ? <Layers className="size-4" aria-hidden /> : <History className="size-4" aria-hidden />}
                  {v === "positions" ? "Positions" : "History"}
                </button>
              ))}
            </div>
          </div>
        }
      >
        {view === "history" ? (
          !opened ? (
            <EmptyState icon={FlaskConical} title="No finished trades yet">A trade shows here once you sell all of a token.</EmptyState>
          ) : history === null || history.key !== historyKey ? (
            <div className="flex flex-col gap-3 p-4" role="status" aria-label="Reading your trades">
              <Skeleton className="h-12 w-full" />
              <Skeleton className="h-12 w-full" />
              <Skeleton className="h-12 w-full" />
            </div>
          ) : history.failed || history.read === null ? (
            <EmptyState icon={FlaskConical} title="Your trades couldn't be read" action={<button type="button" onClick={() => { setHistory(null); setHistoryTries((t) => t + 1); }} className={link}>Try again</button>}>
              Check your connection, then try again.
            </EmptyState>
          ) : (finished?.length ?? 0) === 0 ? (
            <EmptyState icon={FlaskConical} title="No finished trades yet">A trade shows here once you sell all of a token.</EmptyState>
          ) : (
            <div className="px-4">
              {shownFinished.length > 0 && (
                <PaperHistoryRows
                  trades={shownFinished}
                  now={now}
                  onShare={(t, b) => setCard(cardForTrade(t, b))}
                  onTrade={(mint, rb, chain) => { if (chain !== "solana") return router.push(paperTokenHref(mint, "buy", chain)); const b = rb ?? briefs[mint]; setStartWith({ mint, symbol: b?.symbol ?? "", name: b?.name ?? "", logo: b?.logo ?? null }); ask("buy"); }}
                  isHidden={(t) => hidden.includes(t.signature)}
                  onHide={(t, on) => hide(t.signature, on)}
                />
              )}
              {hiddenFinished > 0 && (
                <p className="py-3.5 text-sm text-muted-foreground">
                  {hiddenFinished} hidden trade{hiddenFinished === 1 ? "" : "s"}.{" "}
                  <button type="button" onClick={() => setShowHidden(true)} className="font-bold text-foreground underline underline-offset-4 hover:text-primary">Show</button>
                </p>
              )}
            </div>
          )
        ) : positions.length === 0 ? (
          <EmptyState icon={FlaskConical} title="No open positions">
            Use the search at the top of the page to find a token and open your first position.
          </EmptyState>
        ) : (
          <div className="px-4">
            {shown.length > 0 && <PositionRows positions={shown} now={now} briefs={briefs} hrefFor={(m) => paperTokenHref(m, undefined, chainOf.get(m))} actions={rowActions} />}
            {hiddenOut > 0 && (
              <p className="py-3.5 text-sm text-muted-foreground">
                {hiddenOut} hidden position{hiddenOut === 1 ? "" : "s"}. Still in your account.{" "}
                <button type="button" onClick={() => setShowHidden(true)} className="font-bold text-foreground underline underline-offset-4 hover:text-primary">Show</button>
              </p>
            )}
            {showHidden && hidden.length > 0 && (
              <p className="py-3.5 text-sm text-muted-foreground">
                <button type="button" onClick={() => setShowHidden(false)} className="font-bold text-foreground underline underline-offset-4 hover:text-primary">Hide them again</button>
              </p>
            )}
          </div>
        )}
      </Section>
      <div className="flex flex-wrap items-center justify-between gap-x-6 gap-y-3">
        <div className="flex min-w-0 flex-col gap-1 text-xs text-muted-foreground">
          {opened ? (
          <p className="flex items-center gap-1">
            <span>Demo account {shortMint(account.address)}</span>
            <button
              type="button"
              onClick={() => void navigator.clipboard?.writeText(account.address).then(() => (setCopied(true), setTimeout(() => setCopied(false), 1500)))}
              aria-label={copied ? "Address copied" : "Copy the demo account address"}
              title={copied ? "Copied" : account.address}
              className="grid size-6 shrink-0 place-items-center transition-colors hover:text-foreground"
            >
              {copied ? <Check className="size-3.5 text-primary" aria-hidden /> : <Copy className="size-3.5" aria-hidden />}
            </button>
          </p>
          ) : (
            <p>Your demo account opens with your first trade.</p>
          )}
          <p>{opened && <>{account.tradeCount.toString()} {account.tradeCount === 1n ? "trade" : "trades"} · </>}{walletLine}</p>
        </div>
        {/* Starting over means something to start over from: not before the first trade. */}
        {opened && (account.tradeCount > 0n || account.holdings.length > 0 || perpsOpen > 0) && (
          <button type="button" onClick={() => ask("reset")} className="inline-flex h-9 shrink-0 items-center gap-2 border border-destructive/50 px-4 text-sm font-bold text-destructive transition-colors hover:border-destructive hover:bg-destructive hover:text-white">
            <RotateCcw className="size-4" aria-hidden /> Reset account
          </button>
        )}
      </div>

      {solDialog}
      <PnlCardDialog card={card} onClose={() => setCard(null)} />
      {dialog === "sell" && (
        <PaperTradeDialog key={`sell-${startWith?.mint ?? ""}`} startSide="sell" initial={startWith} open onClose={() => setDialog(null)} account={account} opened={opened} trader={signer.address} signer={signer} onDone={(next) => void refresh(next, p.account)} />
      )}
      {dialog === "buy" && (
        <PaperTradeDialog key={`buy-${startWith?.mint ?? ""}`} startSide="buy" initial={startWith} open onClose={() => setDialog(null)} account={account} opened={opened} trader={signer.address} signer={signer} onDone={(next) => void refresh(next, p.account)} />
      )}
      <Modal open={dialog === "reset"} onClose={() => !busy && setDialog(null)} title="Reset your demo account" className="sm:max-w-md">
        <div className="flex flex-col gap-4">
          <p className="text-sm leading-relaxed text-muted-foreground">This clears every holding and perp position without selling or closing them, and sets your balance back to {START}. It cannot be undone. Your wallet asks you to sign it to confirm.</p>
          {error && <p role="alert" className="border border-destructive/50 bg-destructive/10 px-3 py-2 text-sm font-bold">{error}</p>}
          <div className="flex flex-wrap items-center justify-end gap-3">
            <button type="button" onClick={() => setDialog(null)} disabled={busy} className={link}>Cancel</button>
            <button type="button" onClick={() => void send(buildResetTx, (a) => (a?.resetCount ?? 0) > account.resetCount)} disabled={busy} className="inline-flex h-11 items-center gap-2 border border-destructive bg-destructive px-6 text-sm font-bold text-white transition-opacity hover:opacity-90 disabled:opacity-50">
              {busy ? <MarkLoader className="size-4" /> : <RotateCcw className="size-4" aria-hidden />} {busy ? "Waiting for your wallet" : "Reset account"}
            </button>
          </div>
        </div>
      </Modal>
    </div>
  );
}
