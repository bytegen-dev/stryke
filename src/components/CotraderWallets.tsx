"use client";

import { Bot } from "lucide-react";
import Link from "next/link";
import { useTranslations } from "next-intl";
import { useCallback, useEffect, useState } from "react";
import { AgentWalletDialog } from "@/components/AgentWalletDialog";
import { AgentLogo } from "@/components/AgentLogo";
import { Section } from "@/components/kit/kit";
import { useMoney } from "@/components/SettingsProvider";
import type { Agent } from "@/lib/agent/profile.ts";
import { shortMint } from "@/lib/format.ts";

interface Row {
  agent: Agent;
  address: string | null;
  usdc: number | null;
  /** The wallet couldn't be asked about, so whether there is one is not known. */
  unread: boolean;
}

/** Each CoTrader's own wallet, on the Wallets screen. Nothing is shown when there is no CoTrader, or wallets are not set up here. */
export function CotraderWallets() {
  const t = useTranslations("agentWallet");
  const money = useMoney();
  const [rows, setRows] = useState<Row[]>([]);
  const [open, setOpen] = useState<Agent | null>(null);

  const load = useCallback(async () => {
    const res = await fetch("/api/agent", { cache: "no-store" }).catch(() => null);
    if (!res?.ok) return;
    const { agents } = (await res.json()) as { agents: Agent[] };
    const read = await Promise.all(
      agents.map(async (agent): Promise<Row | null> => {
        const r = await fetch(`/api/agent/${agent.id}/wallet`, { cache: "no-store" }).catch(() => null);
        if (!r?.ok) return { agent, address: null, usdc: null, unread: true };
        const j = (await r.json()) as { available: boolean; wallet: { address: string } | null; holdings?: { usdc: number } };
        return j.available ? { agent, address: j.wallet?.address ?? null, usdc: j.holdings?.usdc ?? null, unread: false } : null;
      }),
    );
    setRows(read.filter((r): r is Row => r !== null));
  }, []);

  useEffect(() => {
    void Promise.resolve().then(load);
  }, [load]);

  if (rows.length === 0) return null;
  return (
    <>
      <Section icon={Bot} title={t("section")} info={t("sectionInfo")}>
        <ul>
          {rows.map(({ agent, address, usdc, unread }) => (
            <li key={agent.id} className="flex items-center gap-3 border-b border-border px-4 py-3 last:border-b-0">
              <AgentLogo logo={agent.logo} size={36} />
              <div className="flex min-w-0 flex-1 flex-col">
                <Link href={`/agents/${agent.id}`} className="w-fit max-w-full truncate text-sm font-bold underline-offset-4 hover:text-primary hover:underline">{t("title", { name: agent.name })}</Link>
                <span className="truncate text-xs text-muted-foreground">
                  {unread ? t("unread") : address ? <>{shortMint(address)}{usdc !== null && <> · {money(usdc, "USD")} USDC</>}</> : t("noWallet")}
                </span>
              </div>
              <button type="button" onClick={() => setOpen(agent)} className="corners-diag shrink-0 text-sm font-bold text-primary underline-offset-4 hover:underline">
                {address || unread ? t("manage") : t("create")}
              </button>
            </li>
          ))}
        </ul>
      </Section>
      <AgentWalletDialog agent={open} onClose={() => { setOpen(null); void load(); }} />
    </>
  );
}
