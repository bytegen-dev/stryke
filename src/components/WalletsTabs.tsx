"use client";

import { useRouter } from "next/navigation";
import { useTranslations } from "next-intl";
import { Tabs } from "@/components/kit/Tabs";

export type WalletsTab = "wallets" | "trades";

/** The Wallets screen's two parts. The address says which is open, so a link can point at either. */
export function WalletsTabs({ value }: { value: WalletsTab }) {
  const nav = useTranslations("nav");
  const router = useRouter();
  return <Tabs label={nav("wallets")} value={value} onChange={(tab) => router.replace(tab === "trades" ? "/wallets?tab=trades" : "/wallets", { scroll: false })} tabs={[{ id: "wallets", label: nav("wallets") }, { id: "trades", label: nav("trades") }]} />;
}
