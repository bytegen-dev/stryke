"use client";

import { ArrowDownToLine, FlaskConical, KeyRound, LineChart, MousePointerClick, PenLine, ShieldCheck, TrendingUp, Wallet } from "lucide-react";
import { useTranslations } from "next-intl";
import { usePerpProvider } from "@/components/perps/usePerpProvider";
import { Flow, PerpsDepositVisual, PerpsKeyVisual } from "@/components/shell/IntroVisuals";

/** The guide's funding step, for the provider the person picked. */
export function PerpsFundVisual() {
  const t = useTranslations("intro");
  const { provider } = usePerpProvider();
  if (provider === "hyperliquid") return <PerpsDepositVisual />;
  const steps = {
    jupiter: [{ icon: Wallet, label: t("vJupUsdc") }, { icon: ArrowDownToLine, label: t("vJupMargin") }, { icon: TrendingUp, label: t("vOpenPosition") }],
    strike: [{ icon: Wallet, label: t("vStAccount") }, { icon: ArrowDownToLine, label: t("vStFunds") }, { icon: TrendingUp, label: t("vStTrade") }],
    phoenix: [{ icon: FlaskConical, label: t("vPxDollars") }, { icon: LineChart, label: t("vPxPrices") }, { icon: TrendingUp, label: t("vPxPosition") }],
  }[provider];
  return <Flow key={provider} steps={steps} />;
}

/** The guide's signing step, for the provider the person picked. */
export function PerpsSignVisual() {
  const t = useTranslations("intro");
  const { provider } = usePerpProvider();
  if (provider === "hyperliquid") return <PerpsKeyVisual />;
  const steps = {
    jupiter: [{ icon: MousePointerClick, label: t("vJupOrder") }, { icon: Wallet, label: t("vJupShows") }, { icon: PenLine, label: t("vJupSign") }],
    strike: [{ icon: KeyRound, label: t("vStCreate") }, { icon: PenLine, label: t("vStAdd") }, { icon: ShieldCheck, label: t("vStSafe") }],
    phoenix: [{ icon: MousePointerClick, label: t("vPxOrder") }, { icon: Wallet, label: t("vPxApprove") }, { icon: ShieldCheck, label: t("vPxSafe") }],
  }[provider];
  return <Flow key={provider} steps={steps} />;
}
