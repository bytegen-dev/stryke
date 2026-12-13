"use client";

import { ArrowDownToLine, Ban, ExternalLink, Bot, BellRing, Coins, DollarSign, Eye, FlaskConical, Gauge, KeyRound, Layers, LineChart, ListChecks, type LucideIcon, MessageSquare, MousePointerClick, PenLine, Radar, Rocket, Search, ShieldAlert, ShieldCheck, Smartphone, Store, Target, Trophy, TrendingDown, TrendingUp, Wallet } from "lucide-react";
import { useTranslations } from "next-intl";
import { Fragment, type ReactNode, useEffect, useState } from "react";
import { BrandMark } from "@/components/BrandMark";
import { cn } from "@/lib/utils";
import type { IconComponent } from "@/components/kit/kit";
import { HyperliquidIcon } from "@/components/BrandIcons";

/**
 * The pictures of the first-run intro: each one builds itself a piece at a time, so the person watches how the CoTrader works rather than reading a list.
 * (The shape of it, a welcome and then diagrams that assemble beside the words, follows the onboarding of ../masumi-saas.)
 */

/** Raises a number one step at a time, on a timer, starting over when `key` changes. */
export function usePhase(delays: number[]): number {
  const [phase, setPhase] = useState(0);
  const key = delays.join(",");
  useEffect(() => {
    const timers = key.split(",").map((d, i) => setTimeout(() => setPhase(i + 1), Number(d)));
    return () => timers.forEach(clearTimeout);
  }, [key]);
  return phase;
}

export const reveal = (visible: boolean) => cn("transition-all duration-500 ease-out", visible ? "translate-y-0 opacity-100" : "translate-y-3 opacity-0");

function Node({ icon: Icon, label, visible, highlighted = false }: { icon: IconComponent; label: string; visible: boolean; highlighted?: boolean }) {
  return (
    <div className={cn("flex w-full max-w-[260px] items-center gap-3 border bg-card px-3 py-2.5", reveal(visible), highlighted ? "border-primary/50 bg-primary/10" : "border-border")}>
      <div className={cn("grid size-9 shrink-0 place-items-center border", highlighted ? "border-primary/40 text-primary" : "border-border text-muted-foreground")}>
        <Icon className="size-4" strokeWidth={1.75} aria-hidden />
      </div>
      <span className="text-xs font-bold leading-snug">{label}</span>
    </div>
  );
}

function Connector({ visible }: { visible: boolean }) {
  return (
    <div className={cn("flex w-full justify-center overflow-hidden text-primary/60 transition-all duration-500 ease-out", visible ? "h-5 opacity-100" : "h-0 opacity-0")} aria-hidden>
      <svg viewBox="0 0 2 20" className="h-full w-0.5" preserveAspectRatio="none" fill="none">
        <line x1="1" y1="0" x2="1" y2="20" stroke="currentColor" strokeWidth="2" />
      </svg>
    </div>
  );
}

function Fork({ visible }: { visible: boolean }) {
  return (
    <div className={cn("w-full overflow-hidden text-primary/60 transition-all duration-500 ease-out", visible ? "max-h-10 opacity-100" : "max-h-0 opacity-0")} aria-hidden>
      <svg viewBox="0 0 300 32" className="mx-auto block h-8 w-full max-w-[300px]" fill="none">
        <path d="M150 0 V12 M72 12 H228 M72 12 V32 M228 12 V32" stroke="currentColor" strokeWidth="2" strokeLinecap="square" />
        <circle cx="150" cy="12" r="2.5" className="fill-primary/80" />
      </svg>
    </div>
  );
}

function Branch({ icon: Icon, label, visible }: { icon: LucideIcon; label: string; visible: boolean }) {
  return (
    <div className={cn("flex min-h-24 flex-col items-center gap-2 border border-border bg-card px-2.5 py-3 text-center", reveal(visible))}>
      <div className="grid size-9 place-items-center border border-primary/40 bg-primary/10 text-primary">
        <Icon className="size-4" strokeWidth={1.75} aria-hidden />
      </div>
      <span className="text-balance text-[11px] font-bold leading-snug">{label}</span>
    </div>
  );
}

const Stage = ({ children }: { children: ReactNode }) => <div className="flex h-full w-full flex-col items-center justify-center px-5 pt-14 pb-6 md:py-6">{children}</div>;

/** Step 1: your wallet, read trade by trade, becomes tracked positions. */
export function WalletVisual() {
  const t = useTranslations("intro");
  const p = usePhase([200, 650, 1100]);
  return (
    <Stage>
      <Node icon={Wallet} label={t("vWallet")} visible={p >= 1} />
      <Connector visible={p >= 2} />
      <Node icon={Radar} label={t("vRead")} visible={p >= 2} />
      <Connector visible={p >= 3} />
      <Node icon={Eye} label={t("vTracked")} visible={p >= 3} highlighted />
    </Stage>
  );
}

/** Step 2: a price move meets your own rule and becomes an alert. */
export function RulesVisual() {
  const t = useTranslations("intro");
  const p = usePhase([200, 650, 1100]);
  return (
    <Stage>
      <Node icon={TrendingDown} label={t("vFalls")} visible={p >= 1} />
      <Connector visible={p >= 2} />
      <Node icon={ShieldAlert} label={t("vStop")} visible={p >= 2} />
      <Connector visible={p >= 3} />
      <Node icon={BellRing} label={t("vAlertDecide")} visible={p >= 3} highlighted />
    </Stage>
  );
}

/** Step 3: one alert reaches you in more than one place. */
export function AlertsVisual() {
  const t = useTranslations("intro");
  const p = usePhase([200, 650]);
  return (
    <Stage>
      <div className="w-full max-w-[300px]">
        <div className="mx-auto w-full max-w-[210px]">
          <Node icon={BellRing} label={t("vRaised")} visible={p >= 1} highlighted />
        </div>
        <Fork visible={p >= 2} />
        <div className="-mt-px grid grid-cols-2 gap-3">
          <Branch icon={Smartphone} label={t("vPhone")} visible={p >= 2} />
          <Branch icon={ListChecks} label={t("vAlertsScreen")} visible={p >= 2} />
        </div>
      </div>
    </Stage>
  );
}

/** Demo trading, step 1: one demo account, $10,000 for both kinds of trading. */
export function PaperMoneyVisual() {
  const t = useTranslations("intro");
  const p = usePhase([200, 650]);
  return (
    <Stage>
      <div className="w-full max-w-[300px]">
        <div className="mx-auto w-full max-w-[210px]">
          <Node icon={FlaskConical} label={t("vDemoAccount")} visible={p >= 1} highlighted />
        </div>
        <Fork visible={p >= 2} />
        <div className="-mt-px grid grid-cols-2 gap-3">
          <Branch icon={Coins} label={t("vSpot")} visible={p >= 2} />
          <Branch icon={DollarSign} label={t("vPerps")} visible={p >= 2} />
        </div>
      </div>
    </Stage>
  );
}

/** Paper trading, step 2: a spot trade, from choosing a token to a tracked position. */
export function PaperSpotVisual() {
  const t = useTranslations("intro");
  const p = usePhase([200, 650, 1100]);
  return (
    <Stage>
      <Node icon={Search} label={t("vPick")} visible={p >= 1} />
      <Connector visible={p >= 2} />
      <Node icon={PenLine} label={t("vSigns")} visible={p >= 2} />
      <Connector visible={p >= 3} />
      <Node icon={LineChart} label={t("vRealPrice")} visible={p >= 3} highlighted />
    </Stage>
  );
}

/** Paper trading, step 3: leverage turns a small amount into a bigger position. */
export function PaperLeverageVisual() {
  const t = useTranslations("intro");
  const p = usePhase([200, 650, 1100]);
  return (
    <Stage>
      <Node icon={Wallet} label={t("vPutIn")} visible={p >= 1} />
      <Connector visible={p >= 2} />
      <Node icon={Gauge} label={t("vLeverage")} visible={p >= 2} />
      <Connector visible={p >= 3} />
      <Node icon={Layers} label={t("vPosition1000")} visible={p >= 3} highlighted />
    </Stage>
  );
}

/** Paper trading, step 4: a stop and a take profit, each closing part or all of a position. */
export function PaperExitsVisual() {
  const t = useTranslations("intro");
  const p = usePhase([200, 650]);
  return (
    <Stage>
      <div className="w-full max-w-[300px]">
        <div className="mx-auto w-full max-w-[210px]">
          <Node icon={Layers} label={t("vOpenPosition")} visible={p >= 1} highlighted />
        </div>
        <Fork visible={p >= 2} />
        <div className="-mt-px grid grid-cols-2 gap-3">
          <Branch icon={TrendingDown} label={t("vStopCloses")} visible={p >= 2} />
          <Branch icon={TrendingUp} label={t("vTakeProfit")} visible={p >= 2} />
        </div>
      </div>
    </Stage>
  );
}


/** Predict, step 1: a yes or no question, with a chance the market puts on it. */
export function PredictQuestionVisual() {
  const t = useTranslations("intro");
  const p = usePhase([200, 650, 1100]);
  return (
    <Stage>
      <Node icon={Target} label={t("vPrQuestion")} visible={p >= 1} />
      <Connector visible={p >= 2} />
      <div className={cn("flex w-full max-w-[260px] flex-col gap-2 border border-border bg-card px-3 py-3", reveal(p >= 2))}>
        <div className="flex items-baseline justify-between text-xs font-bold tabular-nums">
          <span className="text-primary">{t("vPrYes")}</span>
          <span className="text-accent">{t("vPrNo")}</span>
        </div>
        <div className="flex h-1.5 w-full gap-px" aria-hidden>
          <span className="bg-primary transition-[width] duration-700 ease-out" style={{ width: p >= 3 ? "62%" : "50%" }} />
          <span className="flex-1 bg-accent/70" />
        </div>
      </div>
    </Stage>
  );
}

/** Predict, step 2: you pick a side, and a share pays $1 if that side is right. */
export function PredictPayoutVisual() {
  const t = useTranslations("intro");
  const p = usePhase([200, 650, 1100]);
  return (
    <Stage>
      <Node icon={Coins} label={t("vPrBuy")} visible={p >= 1} />
      <Connector visible={p >= 2} />
      <Node icon={Target} label={t("vPrWait")} visible={p >= 2} />
      <Connector visible={p >= 3} />
      <Node icon={Trophy} label={t("vPrPays")} visible={p >= 3} highlighted />
    </Stage>
  );
}

/** Predict, step 3: sell any time at the price of the day, or hold until the question is decided. */
export function PredictExitVisual() {
  const t = useTranslations("intro");
  const p = usePhase([200, 650]);
  return (
    <Stage>
      <div className="w-full max-w-[300px]">
        <div className="mx-auto w-full max-w-[210px]">
          <Node icon={Layers} label={t("vPrShares")} visible={p >= 1} highlighted />
        </div>
        <Fork visible={p >= 2} />
        <div className="-mt-px grid grid-cols-2 gap-3">
          <Branch icon={TrendingUp} label={t("vPrSell")} visible={p >= 2} />
          <Branch icon={Trophy} label={t("vPrHold")} visible={p >= 2} />
        </div>
      </div>
    </Stage>
  );
}

/** A link in an intro step, to a page outside the app. */
function IntroLink({ link, className }: { link: { label: string; href: string }; className?: string }) {
  const t = useTranslations("shell");
  return (
    <a href={link.href} target="_blank" rel="noopener noreferrer" className={cn("inline-flex items-center gap-1.5 text-sm font-bold text-primary underline underline-offset-4 hover:opacity-80", className)}>
      {link.label}
      <ExternalLink className="size-3.5" aria-hidden />
      <span className="sr-only">{t("newTabSr")}</span>
    </a>
  );
}

/** The welcome: the mark (or the icon of what the intro is about) turns in, then the words follow one after the other. */
/** Live perps, step 1: USDC goes from the wallet on Arbitrum, through Hyperliquid's bridge, into its own Hyperliquid account. */
export function PerpsDepositVisual() {
  const t = useTranslations("intro");
  const p = usePhase([200, 650, 1100]);
  return (
    <Stage>
      <Node icon={Wallet} label={t("vUsdc")} visible={p >= 1} />
      <Connector visible={p >= 2} />
      <Node icon={ArrowDownToLine} label={t("vBridge")} visible={p >= 2} />
      <Connector visible={p >= 3} />
      <Node icon={HyperliquidIcon} label={t("vHlAccount")} visible={p >= 3} highlighted />
    </Stage>
  );
}

/** Live perps, step 2: the wallet approves a trading key once; the key can trade and nothing more. */
export function PerpsKeyVisual() {
  const t = useTranslations("intro");
  const p = usePhase([200, 650, 1100]);
  return (
    <Stage>
      <div className="w-full max-w-[300px]">
        <div className="mx-auto w-full max-w-[210px]">
          <Node icon={PenLine} label={t("vSignsOnce")} visible={p >= 1} />
          <Connector visible={p >= 2} />
          <Node icon={KeyRound} label={t("vKey")} visible={p >= 2} highlighted />
        </div>
        <Fork visible={p >= 3} />
        <div className="-mt-px grid grid-cols-2 gap-3">
          <Branch icon={TrendingUp} label={t("vOpensCloses")} visible={p >= 3} />
          <Branch icon={Ban} label={t("vNoWithdraw")} visible={p >= 3} />
        </div>
      </div>
    </Stage>
  );
}

/** Live perps, step 4: a CoTrader suggests, the person decides. */
export function PerpsCoTraderVisual() {
  const t = useTranslations("intro");
  const p = usePhase([200, 650, 1100]);
  return (
    <Stage>
      <Node icon={Bot} label={t("vSuggests")} visible={p >= 1} />
      <Connector visible={p >= 2} />
      <Node icon={Eye} label={t("vCheck")} visible={p >= 2} />
      <Connector visible={p >= 3} />
      <Node icon={MousePointerClick} label={t("vNothing")} visible={p >= 3} highlighted />
    </Stage>
  );
}

/** The welcome's perps step: your wallet signs, you go long or short, on the provider you chose. */
export function PerpsOverviewVisual() {
  const t = useTranslations("intro");
  const p = usePhase([200, 650, 1100]);
  return (
    <Stage>
      <Node icon={PenLine} label={t("vPerpsWallet")} visible={p >= 1} />
      <Connector visible={p >= 2} />
      <Node icon={TrendingUp} label={t("vPerpsLeverage")} visible={p >= 2} />
      <Connector visible={p >= 3} />
      <Node icon={Store} label={t("vPerpsProviders")} visible={p >= 3} highlighted />
    </Stage>
  );
}

export function Welcome({ title, text, icon: Icon, link }: { title: string; text: string; icon?: IconComponent; link?: { label: string; href: string } }) {
  const p = usePhase([480, 780]);
  return (
    <>
      {Icon ? (
        <div className="intro-logo grid size-[72px] place-items-center border border-primary/40 bg-primary/10 text-primary">
          <Icon className="size-8" strokeWidth={1.5} aria-hidden />
        </div>
      ) : (
        <BrandMark size={72} className="intro-logo size-[72px] object-contain" />
      )}
      <h2 className={cn("mt-8 font-heading text-3xl font-medium tracking-tight", reveal(p >= 1))}>
        {title}
      </h2>
      <p className={cn("mt-3 max-w-lg text-[15px] leading-relaxed text-muted-foreground", reveal(p >= 2))}>{text}</p>
      {link && <IntroLink link={link} className={cn("mt-3", reveal(p >= 2))} />}
    </>
  );
}

/** A step's words: the title, then the description. */
export function StepText({ title, text, link }: { title: string; text: string; link?: { label: string; href: string } }) {
  const p = usePhase([120, 420]);
  return (
    <div className="md:self-start md:text-left">
      <h2 className={cn("font-heading text-2xl font-medium tracking-tight", reveal(p >= 1))}>
        {title}
      </h2>
      <p className={cn("mx-auto mt-3 max-w-sm text-[15px] leading-relaxed text-muted-foreground md:mx-0", reveal(p >= 2))}>{text}</p>
      {link && <IntroLink link={link} className={cn("mt-3", reveal(p >= 2))} />}
    </div>
  );
}

/** Research, step 1: a swap's price set against the market price of its minute; the gap is the cost. */
export function ResearchExecutionVisual() {
  const t = useTranslations("intro");
  const p = usePhase([200, 650, 1100]);
  return (
    <Stage>
      <Node icon={Coins} label={t("vRsFill")} visible={p >= 1} />
      <Connector visible={p >= 2} />
      <Node icon={LineChart} label={t("vRsMarket")} visible={p >= 2} />
      <Connector visible={p >= 3} />
      <Node icon={Gauge} label={t("vRsCost")} visible={p >= 3} highlighted />
    </Stage>
  );
}

/** Research, step 2: the same coin pays different funding on two venues. */
export function ResearchFundingVisual() {
  const t = useTranslations("intro");
  const p = usePhase([200, 650, 1100]);
  return (
    <Stage>
      <Node icon={TrendingUp} label={t("vRsVenueA")} visible={p >= 1} />
      <Connector visible={p >= 2} />
      <Node icon={TrendingDown} label={t("vRsVenueB")} visible={p >= 2} />
      <Connector visible={p >= 3} />
      <Node icon={Radar} label={t("vRsGap")} visible={p >= 3} highlighted />
    </Stage>
  );
}

/** Research, step 4: a stock token on Solana set against the stock's own price. */
export function ResearchPremiumVisual() {
  const t = useTranslations("intro");
  const p = usePhase([200, 650, 1100]);
  return (
    <Stage>
      <Node icon={Store} label={t("vRsToken")} visible={p >= 1} />
      <Connector visible={p >= 2} />
      <Node icon={DollarSign} label={t("vRsRef")} visible={p >= 2} />
      <Connector visible={p >= 3} />
      <Node icon={Gauge} label={t("vRsPrem")} visible={p >= 3} highlighted />
    </Stage>
  );
}

/** Wallets: any address can be watched, with nothing signed, and rules set for it. */
export function WatchVisual() {
  const t = useTranslations("intro");
  const p = usePhase([200, 650, 1100]);
  return (
    <Stage>
      <Node icon={Search} label={t("vWaAddr")} visible={p >= 1} />
      <Connector visible={p >= 2} />
      <Node icon={Eye} label={t("vWaWatch")} visible={p >= 2} />
      <Connector visible={p >= 3} />
      <Node icon={ListChecks} label={t("vWaRules")} visible={p >= 3} highlighted />
    </Stage>
  );
}

/** Trades: what is held now, the trades finished, and what each returned. */
export function TradesVisual() {
  const t = useTranslations("intro");
  const p = usePhase([200, 650, 1100]);
  return (
    <Stage>
      <Node icon={Layers} label={t("vTrHold")} visible={p >= 1} />
      <Connector visible={p >= 2} />
      <Node icon={ListChecks} label={t("vTrDone")} visible={p >= 2} />
      <Connector visible={p >= 3} />
      <Node icon={TrendingUp} label={t("vTrResult")} visible={p >= 3} highlighted />
    </Stage>
  );
}

/** Calls: a chat goes in, every called token is checked, and who calls well comes out. */
export function CallsVisual() {
  const t = useTranslations("intro");
  const p = usePhase([200, 650, 1100]);
  return (
    <Stage>
      <Node icon={ArrowDownToLine} label={t("vCaUpload")} visible={p >= 1} />
      <Connector visible={p >= 2} />
      <Node icon={Search} label={t("vCaCheck")} visible={p >= 2} />
      <Connector visible={p >= 3} />
      <Node icon={Trophy} label={t("vCaBest")} visible={p >= 3} highlighted />
    </Stage>
  );
}

/** CoTraders: create one, choose how it speaks, ask it about your wallets. */
export function AgentsVisual() {
  const t = useTranslations("intro");
  const p = usePhase([200, 650, 1100]);
  return (
    <Stage>
      <Node icon={Bot} label={t("vAgCreate")} visible={p >= 1} />
      <Connector visible={p >= 2} />
      <Node icon={PenLine} label={t("vAgVoice")} visible={p >= 2} />
      <Connector visible={p >= 3} />
      <Node icon={Eye} label={t("vAgAsk")} visible={p >= 3} highlighted />
    </Stage>
  );
}

/** Three things that follow one another, the last one lit. */
export function Flow({ steps }: { steps: { icon: IconComponent; label: string }[] }) {
  const p = usePhase([200, 650, 1100]);
  return (
    <Stage>
      {steps.map((s, i) => (
        <Fragment key={s.label}>
          {i > 0 && <Connector visible={p >= i + 1} />}
          <Node icon={s.icon} label={s.label} visible={p >= i + 1} highlighted={i === steps.length - 1} />
        </Fragment>
      ))}
    </Stage>
  );
}

/** A CoTrader's own wallet: what is asked in chat, checked, then swapped. */
export function AgentWalletVisual() {
  const t = useTranslations("intro");
  return <Flow steps={[{ icon: MessageSquare, label: t("vWlAsk") }, { icon: ShieldCheck, label: t("vWlCheck") }, { icon: Wallet, label: t("vWlSwap") }]} />;
}

/** A coin found and checked before anything is bought. */
export function CoinsVisual() {
  const t = useTranslations("intro");
  return <Flow steps={[{ icon: Rocket, label: t("vCoFind") }, { icon: ShieldAlert, label: t("vCoCheck") }, { icon: MousePointerClick, label: t("vCoDecide") }]} />;
}

/** A suggestion saved, then scored against what the price did next. */
export function JournalVisual() {
  const t = useTranslations("intro");
  return <Flow steps={[{ icon: PenLine, label: t("vJoSaved") }, { icon: LineChart, label: t("vJoScored") }, { icon: Trophy, label: t("vJoLearn") }]} />;
}
