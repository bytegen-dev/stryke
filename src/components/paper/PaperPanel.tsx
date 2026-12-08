"use client";

import { PnlSwitch, usePnlLabel, usePnlView } from "@/components/PnlSwitch";
import { ArrowLeftRight, Coins, Download, EyeOff, FlaskConical, History, Layers, LogOut, MoreHorizontal, RotateCcw, Target, Wallet } from "lucide-react";
import { useRouter } from "next/navigation";
import { useTranslations } from "next-intl";
import { useCallback, useEffect, useMemo, useState } from "react";
import { EmptyState, Section, StatTile } from "@/components/kit/kit";
import { Modal } from "@/components/kit/Modal";
import { MarkLoader } from "@/components/MarkLoader";
import { WalletChoice } from "@/components/paper/WalletChoice";
import { PaperHistoryRows } from "@/components/paper/PaperHistoryRows";
import { PnlCardDialog, ShareButton } from "@/components/PnlCardDialog";
import { TestSolDialog } from "@/components/paper/TestSolDialog";
import { PaperSearchDialog } from "@/components/paper/PaperSearch";
import { PaperTradeDialog, type Chosen } from "@/components/paper/PaperTradeDialog";
import { TrendingTile } from "@/components/paper/TrendingTile";
import { usePaperAccount } from "@/components/paper/usePaperAccount";
import { useDemoBriefs } from "@/components/paper/useDemoBriefs";
import { PositionRows } from "@/components/PositionRows";
import { Skeleton } from "@/components/ui/skeleton";
import { useFigure, useSettings } from "@/components/SettingsProvider";
import { SyncButton } from "@/components/SyncButton";
import { DemoFooter } from "@/components/paper/DemoFooter";
import { PaperSkeleton } from "@/components/skeletons";
import { Popover, PopoverContent, PopoverTrigger } from "@/components/ui/popover";
import type { TokenBrief } from "@/lib/tokens/batch.ts";
import { readPaperAccount, waitForChange } from "@/lib/paper/account";
import { exportRows, toCsv } from "@/lib/paper/exportHistory.ts";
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
 * The Spot tab of the Demo screen: the wallet's demo account (one per wallet, $10,000 for spot and $10,000 for perps, kept apart), its holdings and finished trades, and buying and selling
 * at real prices without risking anything. The account is opened by the first trade, in the same approval.
 */
/** Saves the account's trades, with the transaction that holds each on the chain, as a CSV file. */
function downloadTrades(read: DemoHistory) {
  const url = URL.createObjectURL(new Blob([toCsv(exportRows(read))], { type: "text/csv" }));
  const a = document.createElement("a");
  a.href = url;
  a.download = "stryke-demo-trades.csv";
  a.click();
  URL.revokeObjectURL(url);
}

export function PaperPanel() {
  const tp = useTranslations("position");
  const t = useTranslations("demo");
  const pp = useTranslations("perps");
  const c = useTranslations("common");
  const pnlLabel = usePnlLabel();
  const p = usePaperAccount();
  const router = useRouter();
  const { signer, replayChecked, fee, needed, lowFee, reading, refresh } = p;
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
  const [searching, setSearching] = useState(false);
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
  const unrealized = positions.reduce((n, x) => n + (x.value === null ? 0 : x.value - x.cost), 0);
  const result = realized + unrealized;
  const [pnlView] = usePnlView();
  const pnlShown = pnlView === "unrealized" ? unrealized : result;
  /** The share of finished spot trades that made money, or null when none finished since the last reset. */
  const winRate = finished && finished.length > 0 ? finished.filter((t) => t.result > 0n).length / finished.length : null;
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
        else setError(t("sentNotUpdated"));
      } catch (e) {
        setError(paperError(e));
      } finally {
        setBusy(false);
      }
    },
    [signer, refresh, t],
  );

  // Not "connect a wallet" until it is known that there is none to use: on a reload the Stryke wallet is found a moment after the page.
  if (!signer && !replayChecked) return <PaperSkeleton />;
  if (!signer || choosing) return <WalletChoice hasSigner={Boolean(signer)} onDone={() => setChoosing(false)} />;
  if (reading || !account) return <PaperSkeleton />;
  if (p.failed) {
    return (
      <Section title={t("account")} icon={FlaskConical}>
        <EmptyState icon={FlaskConical} title={t("unread")} action={<button type="button" onClick={p.retry} className={link}>{c("tryAgain")}</button>}>
          {t("checkConnection")}
        </EmptyState>
      </Section>
    );
  }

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
      continueLabel={{ buy: c("buy"), sell: c("sell"), reset: pp("resetAccount") }[sol ?? "buy"]}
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
    return pos ? positionCard(pos, briefs[mint], { paper: true, hide: settings.hideBalances, doodle: chainOf.get(mint) }) : null;
  };
  /** The card for a finished trade in the history. */
  const cardForTrade = (t: ClosedPaperTrade, rowBrief?: TokenBrief): PnlCardData | null => {
    if (t.pct === null || !Number.isFinite(t.pct)) return null;
    const brief = rowBrief ?? briefs[t.mint];
    return { symbol: brief?.symbol || t.mint.slice(0, 4), name: brief?.name || "", mint: t.mint, logo: brief?.logo ?? null, kind: "closed", paper: true, pct: t.pct, put: settings.hideBalances ? null : usd(t.invested), worth: settings.hideBalances ? null : usd(t.received), unit: "USD", openedAt: t.openedAt, closedAt: t.closedAt, doodle: t.chain };
  };

  const rowMenu = (x: { mint: string }) => {
    const brief = briefs[x.mint];
    const isHidden = hidden.includes(x.mint);
    const item = "flex h-10 w-full items-center gap-2.5 px-2.5 text-left text-sm font-bold transition-colors hover:bg-secondary";
    return (
      <Popover open={menu === x.mint} onOpenChange={(o) => setMenu(o ? x.mint : null)}>
        <PopoverTrigger asChild>
          <button type="button" aria-label={t("actionsFor", { name: brief?.symbol || shortMint(x.mint) })} className="grid size-9 shrink-0 place-items-center border border-border text-muted-foreground transition-colors hover:border-primary/50 hover:text-foreground">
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
            <ArrowLeftRight className="size-4 shrink-0" aria-hidden /> {pp("trade")}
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
            <LogOut className="size-4 shrink-0" aria-hidden /> {c("sell")}
          </button>
          <button type="button" onClick={() => { setMenu(null); hide(x.mint, !isHidden); }} className={item}>
            <EyeOff className="size-4 shrink-0" aria-hidden /> {isHidden ? c("show") : c("hide")}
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
        <StatTile icon={Wallet} label={t("spotBalance")} value={figure(balance, "USD").main} hint={t("cashSpot")} />
        <StatTile icon={Target} label={tp("spotPnl", { label: pnlLabel(pnlView) })} action={<PnlSwitch />} value={`${pnlShown > 0.005 ? "+" : ""}${figure(pnlShown, "USD").main}`} loading={pricing || (opened && !history)} tone={pnlShown > 0.005 ? "good" : pnlShown < -0.005 ? "bad" : undefined} hint={winRate === null ? pp(pnlView === "unrealized" ? "pctOpen" : "pctAll", { pct: ((pnlShown / STARTING_USD) * 100).toFixed(2) }) : t(pnlView === "unrealized" ? "pctOpenWin" : "pctAllWin", { pct: ((pnlShown / STARTING_USD) * 100).toFixed(2), win: Math.round(winRate * 100) })} />
        <StatTile
          icon={Coins}
          label={pp("positions")}
          value={figure(inPositions, "USD").main}
          loading={pricing}
          hint={pp("openCount", { count: positions.length })}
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
        title={pp("trades")}
        icon={ArrowLeftRight}
        action={
          <div className="flex items-center gap-2">
            {history?.read && history.key === historyKey && (history.read.trades.length > 0 || history.read.closes.length > 0) && (
              <button type="button" onClick={() => downloadTrades(history.read!)} aria-label={pp("exportTrades")} title={pp("exportTrades")} className="inline-flex size-9 items-center justify-center gap-2 whitespace-nowrap text-sm font-bold hover:text-primary sm:size-auto sm:px-1 sm:underline sm:underline-offset-4">
                <Download className="size-4" aria-hidden /> <span className="hidden sm:inline">{pp("exportTrades")}</span>
              </button>
            )}
            {/* Positions or history: the same section shows either. */}
            <div role="tablist" aria-label={pp("positionsOrHistory")} className="flex items-center border border-border">
              {(["positions", "history"] as const).map((v) => (
                <button key={v} type="button" role="tab" aria-selected={view === v} onClick={() => setView(v)} className={cn("inline-flex h-9 items-center gap-2 px-3 text-sm font-bold transition-colors", view === v ? "bg-primary text-primary-foreground" : "text-muted-foreground hover:text-foreground")}>
                  {v === "positions" ? <Layers className="size-4" aria-hidden /> : <History className="size-4" aria-hidden />}
                  {v === "positions" ? pp("positions") : pp("history")}
                </button>
              ))}
            </div>
          </div>
        }
      >
        {view === "history" ? (
          !opened ? (
            <EmptyState icon={FlaskConical} title={pp("noFinished")}>{t("finishedEmpty")}</EmptyState>
          ) : history === null || history.key !== historyKey ? (
            <div className="flex flex-col gap-3 p-4" role="status" aria-label={t("readingTrades")}>
              <Skeleton className="h-12 w-full" />
              <Skeleton className="h-12 w-full" />
              <Skeleton className="h-12 w-full" />
            </div>
          ) : history.failed || history.read === null ? (
            <EmptyState icon={FlaskConical} title={t("tradesUnread")} action={<button type="button" onClick={() => { setHistory(null); setHistoryTries((t) => t + 1); }} className={link}>{c("tryAgain")}</button>}>
              {t("checkConnection")}
            </EmptyState>
          ) : (finished?.length ?? 0) === 0 ? (
            <EmptyState icon={FlaskConical} title={pp("noFinished")}>{t("finishedEmpty")}</EmptyState>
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
                  {t("hiddenTrades", { count: hiddenFinished })}{" "}
                  <button type="button" onClick={() => setShowHidden(true)} className="font-bold text-foreground underline underline-offset-4 hover:text-primary">{c("show")}</button>
                </p>
              )}
            </div>
          )
        ) : positions.length === 0 ? (
          <EmptyState icon={FlaskConical} title={pp("noOpen")} action={<button type="button" onClick={() => setSearching(true)} className={link}>{pp("openPosition")}</button>}>
            {t("noOpenText")}
          </EmptyState>
        ) : (
          <div className="px-4">
            {shown.length > 0 && <PositionRows positions={shown} now={now} briefs={briefs} hrefFor={(m) => paperTokenHref(m, undefined, chainOf.get(m))} actions={rowActions} />}
            {hiddenOut > 0 && (
              <p className="py-3.5 text-sm text-muted-foreground">
                {t("hiddenPositions", { count: hiddenOut })}{" "}
                <button type="button" onClick={() => setShowHidden(true)} className="font-bold text-foreground underline underline-offset-4 hover:text-primary">{c("show")}</button>
              </p>
            )}
            {showHidden && hidden.length > 0 && (
              <p className="py-3.5 text-sm text-muted-foreground">
                <button type="button" onClick={() => setShowHidden(false)} className="font-bold text-foreground underline underline-offset-4 hover:text-primary">{t("hideAgain")}</button>
              </p>
            )}
          </div>
        )}
      </Section>
      {/* Starting over means something to start over from: not before the first trade. */}
      <DemoFooter liveHref="/trades" address={account.address} opened={opened} tradeCount={account.tradeCount} onChooseWallet={() => setChoosing(true)} onReset={opened && (account.tradeCount > 0n || account.holdings.length > 0 || perpsOpen > 0) ? () => ask("reset") : undefined} />

      {solDialog}
      <PaperSearchDialog open={searching} onClose={() => setSearching(false)} />
      <PnlCardDialog card={card} onClose={() => setCard(null)} />
      {dialog === "sell" && (
        <PaperTradeDialog key={`sell-${startWith?.mint ?? ""}`} startSide="sell" initial={startWith} open onClose={() => setDialog(null)} account={account} opened={opened} trader={signer.address} signer={signer} onDone={(next) => void refresh(next, p.account)} />
      )}
      {dialog === "buy" && (
        <PaperTradeDialog key={`buy-${startWith?.mint ?? ""}`} startSide="buy" initial={startWith} open onClose={() => setDialog(null)} account={account} opened={opened} trader={signer.address} signer={signer} onDone={(next) => void refresh(next, p.account)} />
      )}
      <Modal open={dialog === "reset"} onClose={() => !busy && setDialog(null)} title={pp("resetTitle")} className="sm:max-w-md">
        <div className="flex flex-col gap-4">
          <p className="text-sm leading-relaxed text-muted-foreground">{pp("resetText", { amount: START })}</p>
          {error && <p role="alert" className="border border-destructive/50 bg-destructive/10 px-3 py-2 text-sm font-bold">{error}</p>}
          <div className="flex flex-wrap items-center justify-end gap-3">
            <button type="button" onClick={() => setDialog(null)} disabled={busy} className={link}>{c("cancel")}</button>
            <button type="button" onClick={() => void send(buildResetTx, (a) => (a?.resetCount ?? 0) > account.resetCount)} disabled={busy} className="inline-flex h-11 items-center gap-2 border border-destructive bg-destructive px-6 text-sm font-bold text-white transition-opacity hover:opacity-90 disabled:opacity-50">
              {busy ? <MarkLoader className="size-4" /> : <RotateCcw className="size-4" aria-hidden />} {busy ? pp("waitingWallet") : pp("resetAccount")}
            </button>
          </div>
        </div>
      </Modal>
    </div>
  );
}
