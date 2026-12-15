import { InDemo } from "@/components/demo/DemoSwitch";
import { DemoWallet } from "@/components/demo/DemoWallet";
import { PaperPanel } from "@/components/paper/PaperPanel";
import type { Metadata } from "next";
import Link from "next/link";
import { ChevronRight, Info } from "lucide-react";
import { getTranslations } from "next-intl/server";
import { CotraderWallets } from "@/components/CotraderWallets";
import { GuidedHeader } from "@/components/shell/SectionGuide";
import { TradesPanel } from "@/components/TradesPanel";
import { ScrambleText } from "@/components/kit/ScrambleText";
import { WalletsTabs } from "@/components/WalletsTabs";
import { WatchPanel } from "@/components/WatchPanel";

type Props = { searchParams: Promise<{ tab?: string }> };

export async function generateMetadata({ searchParams }: Props): Promise<Metadata> {
  const tab = (await searchParams).tab === "trades" ? "trades" : "wallets";
  return { title: (await getTranslations("nav"))(tab), description: (await getTranslations("pages"))(`${tab}Intro`) };
}

export default async function WalletsPage({ searchParams }: Props) {
  const nav = await getTranslations("nav");
  const t = await getTranslations("pages");
  const tab = (await searchParams).tab === "trades" ? "trades" : "wallets";
  // On the Trades tab the title is the way there, "Wallets > Trades": the first part smaller, and a link back.
  const title =
    tab === "trades" ? (
      <span className="flex flex-wrap items-center gap-x-1.5">
        <Link href="/wallets" replace scroll={false} className="text-xl text-muted-foreground transition-colors hover:text-foreground sm:text-2xl"><ScrambleText text={nav("wallets")} /></Link>
        <ChevronRight className="size-5 shrink-0 text-muted-foreground" aria-hidden />
        <ScrambleText text={nav("trades")} />
      </span>
    ) : (
      nav("wallets")
    );
  return (
    <div className="flex flex-col gap-8">
      <GuidedHeader key={tab} guide={tab} title={title}>{t(`${tab}Intro`)}</GuidedHeader>
      <WalletsTabs value={tab} />
      {/* Demo has its own trades and its own account: nothing live, balances above all, is shown there. */}
      {tab === "trades" ? (
        <InDemo demo={<PaperPanel />}>
          <TradesPanel />
        </InDemo>
      ) : (
        <InDemo demo={<DemoWallet />}>
          <WatchPanel />
          <CotraderWallets />
          <div className="flex flex-col gap-3 border-t border-border pt-5 text-sm text-muted-foreground">
            <p className="flex items-start gap-2 text-pretty"><Info className="mt-0.5 size-4 shrink-0" aria-hidden />{t("walletsDefaultNote")}</p>
            <Link href="/account" className="w-fit font-bold text-foreground underline underline-offset-4 hover:text-primary">{t("walletsManage")}</Link>
          </div>
        </InDemo>
      )}
    </div>
  );
}
