"use client";

import { useRouter } from "next/navigation";
import { paperPerpHref } from "@/lib/paper/link.ts";
import { useDemoMode } from "@/components/demo/demoMode";
import { usePaperPerps } from "@/components/perps/usePaperPerps";
import { TestSolNotice } from "@/components/perps/TestSolNotice";
import { WalletChoice } from "@/components/paper/WalletChoice";
import { ArrowDownToLine, Fuel, KeyRound, Landmark, Layers, Search, Settings, Target, Trophy, Wallet, RotateCcw } from "lucide-react";
import Link from "next/link";
import { useTranslations } from "next-intl";
import { useCallback, useEffect, useMemo, useState } from "react";
import { JupiterIcon } from "@/components/BrandIcons";
import { EmptyState, Section, StatTile } from "@/components/kit/kit";
import { Modal } from "@/components/kit/Modal";
import { MarketList } from "@/components/perps/MarketPicker";
import { PerpOrderDialog } from "@/components/perps/PerpOrderDialog";
import { PerpTrades } from "@/components/perps/PerpTrades";
import { useJupiterWallet } from "@/components/perps/useJupiterWallet";
import { PerpAlertsCheck } from "@/components/perps/PerpAlertsHost";
import { usePerpAlerts } from "@/components/perps/perpAlertsStore";
import { JupiterTraders } from "@/components/perps/JupiterTraders";
import { Step } from "@/components/perps/LivePerpsPanel";
import { PerpsSettingsDialog } from "@/components/perps/PerpsSettingsDialog";
import { PnlSwitch, usePnlLabel, usePnlView } from "@/components/PnlSwitch";
import { useFigure } from "@/components/SettingsProvider";
import { useSigningWallet } from "@/components/SigningWalletProvider";
import { PerpsSkeleton } from "@/components/skeletons";
import type { LiveMarket } from "@/lib/perps/jupiterLive.ts";
import type { PerpMarket } from "@/lib/perps/markets.ts";
import { viewAccount, winRateOf, type AccountView, type PaperPerpsAccount, type PerpPosition } from "@/lib/perps/paper.ts";
import type { PerpAction } from "@/lib/perps/signed.ts";
import { DepositContent } from "@/components/DepositDialog";
import { cn } from "@/lib/utils";

interface Held {
  address: string;
  market: LiveMarket;
  side: "long" | "short";
  entryPx: number;
  sizeUsd: number;
  collateralUsd: number;
  openedAt: number;
}
interface Wallet {
  enabled: boolean;
  markets: PerpMarket[];
  /** The markets orders can be placed on: Jupiter's pool. The rest are its beta order book, which can't be traded from here yet. */
  tradable: string[];
  positions: Held[];
  pending: number;
  usdc: number;
  sol: number;
  maxOrderUsd: number;
}

const link = "inline-flex items-center text-sm font-bold underline underline-offset-4 hover:text-primary";
const quiet = "inline-flex h-10 items-center gap-2 border border-border px-3 text-sm font-bold transition-colors hover:border-primary/50 disabled:pointer-events-none disabled:opacity-50";

/** Jupiter's positions as the screens draw any perps account: the wallet's USDC is what is free, each position's collateral is its margin. */
function toAccount(w: Wallet): PaperPerpsAccount {
  const positions = w.positions.map((p): PerpPosition => ({
    id: `${p.market}:${p.side}`,
    market: p.market,
    symbol: p.market,
    side: p.side,
    size: p.sizeUsd / p.entryPx,
    sizeAtOpen: p.sizeUsd / p.entryPx,
    entryPx: p.entryPx,
    leverage: Math.max(1, Math.round(p.sizeUsd / Math.max(p.collateralUsd, 1e-9))),
    marginIn: p.collateralUsd,
    margin: p.collateralUsd,
    openFee: 0,
    funding: 0,
    maintenanceRate: 1 / 250,
    stopPx: null,
    trims: [],
    openedAt: p.openedAt,
    fundingAt: p.openedAt,
  }));
  return { balance: w.usdc, positions, history: [], startedAt: 0, seq: 0 };
}

/**
 * Live perps on Jupiter, laid out like live perps on Hyperliquid: the market search and options at the top, the same four summary cards, then the positions with the same
 * order and close dialogs. Orders are checked against the network first, then the wallet is asked to confirm; Jupiter fills them a few seconds later. The money stays in the
 * person's own wallet, so there is no deposit or withdrawal.
 */
export function JupiterLivePanel({ searching, setSearching }: { searching: boolean; setSearching: (on: boolean) => void }) {
  const t = useTranslations("perps");
  const j = useTranslations("jupLive");
  const c = useTranslations("common");
  const pnlLabel = usePnlLabel();
  const figure = useFigure();
  const [pnlView] = usePnlView();
  const { replayChecked } = useSigningWallet();
  const { signer: liveSigner, address: owner } = useJupiterWallet();
  const alerts = usePerpAlerts("jupLive");
  // In demo mode this same screen is fed by the demo account: its balance, positions and orders, at Jupiter's prices.
  const demo = useDemoMode() === true;
  const router = useRouter();
  const paper = usePaperPerps("jupiter", demo);
  const [resetting, setResetting] = useState(false);
  const [liveData, setData] = useState<Wallet | null>(null);
  const [liveFailed, setFailed] = useState(false);
  const [note, setNote] = useState<string | null>(null);
  const [orderFor, setOrderFor] = useState<PerpMarket | null>(null);
  const [settingsOpen, setSettingsOpen] = useState(false);
  const [adding, setAdding] = useState(false);
  const [beta, setBeta] = useState<PerpMarket | null>(null);

  const load = useCallback(async () => {
    if (!owner || demo) return;
    try {
      const res = await fetch(`/api/perps/jupiter/live?wallet=${encodeURIComponent(owner)}`, { cache: "no-store" });
      const body = (await res.json()) as Wallet & { error?: string };
      if (!res.ok) throw new Error(body.error);
      setData(body);
      setFailed(false);
    } catch {
      setFailed(true);
    }
  }, [owner, demo]);

  useEffect(() => {
    const first = setTimeout(() => void load(), 0);
    const id = setInterval(() => document.visibilityState === "visible" && void load(), 10_000);
    return () => {
      clearTimeout(first);
      clearInterval(id);
    };
  }, [load]);

  const data = useMemo<Wallet | null>(
    () => (!demo ? liveData : paper.account && paper.markets ? { enabled: true, markets: paper.markets, tradable: paper.markets.map((m) => m.name), positions: [], pending: 0, usdc: paper.account.balance, sol: 1, maxOrderUsd: 0 } : null),
    [demo, liveData, paper.account, paper.markets],
  );
  const failed = demo ? paper.failed : liveFailed;
  const liveByName = useMemo(() => new Map((data?.markets ?? []).map((m) => [m.name, m])), [data]);
  const byName = demo ? paper.byName : liveByName;
  const tradable = useMemo(() => (data?.markets ?? []).filter((m) => data?.tradable.includes(m.name)), [data]);
  const liveAccount: AccountView | null = useMemo(() => {
    if (!data) return null;
    const view = viewAccount(toAccount(data), byName);
    const unrealized = view.positions.reduce((s, p) => s + (p.unrealizedPnl ?? 0), 0);
    return { ...view, totalPnl: unrealized, address: owner ?? undefined };
  }, [data, byName, owner]);
  const account = demo ? paper.account : liveAccount;

  /** Checks the order against the network, then has the wallet confirm it. Answers with what went wrong, or null once it was sent. */
  const liveAct = useCallback(
    async (a: PerpAction): Promise<string | null> => {
      if (!owner || !liveSigner) return j("noWalletText");
      let body: Record<string, unknown>;
      if (a.action === "open") {
        if (a.stopPx != null || (a.trims?.length ?? 0) > 0) return j("exitsOff");
        body = { action: "open", market: a.market, side: a.side, margin: a.margin, leverage: a.leverage };
      } else if (a.action === "close") {
        if (a.fraction < 1) return j("wholeOnly");
        const [market, side] = a.id.split(":");
        body = { action: "close", market, side };
      } else {
        return j("exitsOff");
      }
      try {
        const res = await fetch("/api/perps/jupiter/live", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ wallet: owner, ...body }) });
        const built = (await res.json()) as { tx?: string; simulation?: { ok: boolean; error: string | null }; error?: string };
        if (!res.ok || !built.tx) return built.error ?? j("failed");
        if (!built.simulation?.ok) return built.simulation?.error ?? j("failed");
        try {
          await liveSigner.signAndSendTransaction(Uint8Array.from(atob(built.tx), (ch) => ch.charCodeAt(0)));
        } catch {
          return j("declined");
        }
        setNote(j("sent"));
        void load();
        setTimeout(() => void load(), 6000);
        return null;
      } catch {
        return j("failed");
      }
    },
    [owner, liveSigner, load, j],
  );

  const act = demo ? paper.act : liveAct;

  if (demo && paper.needsWallet) return <WalletChoice hasSigner={false} onDone={paper.retry} />;
  if (!demo && replayChecked && !owner) {
    return (
      <Section title={t("title")} icon={JupiterIcon}>
        <EmptyState icon={Wallet} title={j("noWallet")} action={<Link href="/wallets" className={link}>{j("connect")}</Link>}>
          {j("noWalletText")}
        </EmptyState>
      </Section>
    );
  }
  if (!data || !account) {
    if (!failed) return <PerpsSkeleton />;
    return (
      <Section title={t("title")} icon={JupiterIcon}>
        <EmptyState icon={JupiterIcon} title={j("unread")} action={<button type="button" onClick={() => (demo ? paper.retry() : void load())} className={link}>{c("tryAgain")}</button>}>
          {j("unreadText")}
        </EmptyState>
      </Section>
    );
  }

  const inPositions = account.positions.reduce((s, p) => s + p.margin + (p.unrealizedPnl ?? 0), 0);
  const { wins, total, rate: winRate } = winRateOf(account.history);
  const funded = data.usdc >= 1;
  const hasFee = data.sol >= 0.01;
  const ready = funded && hasFee;
  const realized = account.history.reduce((s, h) => s + h.pnl, 0);
  const open = account.positions.reduce((s, p) => s + (p.unrealizedPnl ?? 0), 0);
  const shown = pnlView === "unrealized" ? open : account.totalPnl;
  // A line under a figure says only what the figure doesn't: nothing when it would repeat it.
  const free = inPositions > 0.005 ? t("available", { amount: figure(data.usdc, "USD").main }) : null;
  const sol = demo ? null : j(hasFee ? "solHave" : "solLow", { amount: data.sol.toFixed(data.sol < 1 ? 3 : 2) });
  const tone = shown > 0.005 ? "good" : shown < -0.005 ? "bad" : undefined;

  return (
    <div className="flex flex-col gap-6">
      <div className="flex items-center justify-between gap-3">
        <div className="relative min-w-0 flex-1 sm:max-w-sm">
          <button type="button" onClick={() => setSearching(true)} className="group cut-card pulse-hover inline-flex h-10 w-full items-center gap-2 pl-5 pr-14 text-sm font-normal text-muted-foreground transition-colors [--cut:11px] hover:text-foreground sm:pr-4">
            <Search className="size-4 shrink-0 transition-colors group-hover:text-primary" aria-hidden /> <span className="truncate">{t("searchMarket")}</span>
          </button>
          <button type="button" onClick={() => setSettingsOpen(true)} aria-label={t("settingsOpen")} className="group absolute top-1 right-3 z-10 grid size-8 place-items-center text-muted-foreground transition-colors hover:text-foreground sm:hidden">
            <Settings className="size-4 transition-transform duration-300 group-hover:rotate-90" aria-hidden />
          </button>
        </div>
        <button type="button" onClick={() => setSettingsOpen(true)} aria-label={t("settingsOpen")} className={cn(quiet, "group hidden shrink-0 sm:inline-flex")}>
          <Settings className="size-4 transition-transform duration-300 group-hover:rotate-90" aria-hidden /> {t("options")}
        </button>
      </div>

      <div className="grid auto-rows-fr grid-cols-2 gap-3 lg:grid-cols-4">
        <StatTile icon={Wallet} label={t("portfolio")} value={figure(data.usdc + inPositions, "USD").main} hint={[free, sol].filter(Boolean).join(" · ") || undefined} hintBad={!hasFee} />
        <StatTile icon={Target} label={pnlLabel(pnlView)} action={<PnlSwitch />} value={`${shown > 0.005 ? "+" : ""}${figure(shown, "USD").main}`} tone={tone} hint={Math.abs(realized) > 0.005 && Math.abs(realized - shown) > 0.005 ? t("realizedHint", { amount: figure(realized, "USD").main }) : undefined} />
        <StatTile icon={Layers} label={t("positions")} value={figure(inPositions, "USD").main} hint={data.pending > 0 ? j("pending", { count: data.pending }) : t("openCount", { count: account.positions.length })} />
        <StatTile
          icon={Trophy}
          label={t("winRate")}
          value={winRate === null ? "n/a" : `${Math.round(winRate * 100)}%`}
          tone={winRate === null ? undefined : winRate >= 0.5 ? "good" : "bad"}
          hint={winRate === null ? t("noneFinished") : t("winsOf", { wins, total })}
        />
      </div>

      <div className="flex flex-wrap items-center gap-3">
        {demo ? (
          <button type="button" onClick={() => setResetting(true)} className={cn(quiet, "h-11 px-4")}>
            <RotateCcw className="size-4" aria-hidden /> {t("resetAccount")}
          </button>
        ) : (
          <button type="button" onClick={() => setAdding(true)} className={cn(quiet, "h-11 px-4")}>
            <ArrowDownToLine className="size-4" aria-hidden /> {c("deposit")}
          </button>
        )}
      </div>

      {demo && <TestSolNotice />}
      {!demo && !ready && (
        <Section id="perps-setup" title={t("setUp")} icon={KeyRound}>
          <ol className="flex flex-col">
            <Step n={1} done={funded} icon={Landmark} title={j("setupMoney")} action={!funded && <button type="button" onClick={() => setAdding(true)} className={link}>{c("deposit")}</button>}>
              {funded ? j("setupMoneyDone") : j("setupMoneyText")}
            </Step>
            <Step n={2} done={hasFee} icon={Fuel} title={j("setupFee")} action={!hasFee && <button type="button" onClick={() => setAdding(true)} className={link}>{c("deposit")}</button>}>
              {hasFee ? j("setupFeeDone") : j("setupFeeText")}
            </Step>
          </ol>
        </Section>
      )}
      {!data.enabled && <p className="border border-border bg-secondary px-4 py-3 text-sm">{j("off")}</p>}
      {note && (
        <p role="status" className="flex flex-wrap items-center justify-between gap-3 border border-border bg-secondary px-4 py-3 text-sm">
          {note}
          <button type="button" onClick={() => setNote(null)} className={link}>{t("dismiss")}</button>
        </p>
      )}

      <PerpTrades
        account={account}
        markets={tradable}
        byName={byName}
        act={act}
        linkMarkets={demo}
        provider="jupiter"
        empty={{ text: t("emptyReady"), action: <button type="button" onClick={() => setSearching(true)} className={link}>{t("openPosition")}</button> }}
      />

      <JupiterTraders copy={demo} />

      {!demo && <p className="max-w-xl text-xs leading-relaxed text-muted-foreground">{j("note")}</p>}

      <Modal open={searching} onClose={() => setSearching(false)} title={t("searchMarket")} className="gap-4 sm:max-w-lg">
        <div className="border border-border">
          <MarketList
            markets={data.markets}
            value={null}
            onPick={(m) => {
              setSearching(false);
              // In Demo a market found in search opens its page, to look at before trading. Real money has no market page, so the order opens here.
              if (demo) router.push(paperPerpHref(m.name));
              else if (!data.tradable.includes(m.name)) setBeta(m);
              else if (data.enabled) setOrderFor(m);
            }}
          />
        </div>
      </Modal>
      {orderFor && <PerpOrderDialog key={orderFor.name} open onClose={() => setOrderFor(null)} markets={tradable} balance={data.usdc} act={act} initial={orderFor} positions={account.positions} />}
      {beta && (
        <Modal open onClose={() => setBeta(null)} title={j("betaTitle", { market: beta.symbol })} className="sm:max-w-md">
          <div className="flex flex-col gap-4">
            <p className="text-sm leading-relaxed text-muted-foreground text-pretty">{j("betaText", { market: beta.symbol })}</p>
            <div className="flex justify-end gap-3">
              <button type="button" onClick={() => setBeta(null)} className={cn(quiet, "px-5")}>{c("close")}</button>
              <Link href="/demo?tab=perps" className="cut-btn cut-btn-solid inline-flex h-11 items-center px-6 text-sm font-bold">{j("tryDemo")}</Link>
            </div>
          </div>
        </Modal>
      )}
      <PerpsSettingsDialog open={settingsOpen} onClose={() => setSettingsOpen(false)} mode={demo ? "demo" : "live"} />
      {!demo && alerts.on && <PerpAlertsCheck scope="jupLive" account={account} />}
      <Modal open={resetting} onClose={() => setResetting(false)} title={t("resetTitle")} className="sm:max-w-md">
        <div className="flex flex-col gap-4">
          <p className="text-sm leading-relaxed text-muted-foreground">{t("resetText", { amount: figure(10_000, "USD").main })}</p>
          <div className="flex justify-end gap-3">
            <button type="button" onClick={() => setResetting(false)} className={cn(quiet, "px-5")}>{c("cancel")}</button>
            <button type="button" onClick={() => { setResetting(false); void paper.act({ action: "reset" }).then((e) => e && setNote(e)); }} className="cut-btn cut-btn-solid inline-flex h-11 items-center px-6 text-sm font-bold">{t("resetAccount")}</button>
          </div>
        </div>
      </Modal>
      {adding && owner && <AddMoney address={owner} onClose={() => setAdding(false)} />}
    </div>
  );
}

/** Where to send money: the same deposit dialog as everywhere else (code to scan, address to copy), with a line on what to send. */
function AddMoney({ address, onClose }: { address: string; onClose: () => void }) {
  const j = useTranslations("jupLive");
  const t = useTranslations("depositDlg");
  return (
    <Modal open onClose={onClose} title={j("addTitle")} className="sm:max-w-sm">
      <DepositContent wallets={[{ address, label: t("wallet") }]} initial={address} />
      <p className="mt-4 text-xs leading-relaxed text-muted-foreground text-pretty">{j("addText")} {j("addGas")}</p>
    </Modal>
  );
}
