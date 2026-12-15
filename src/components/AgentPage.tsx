"use client";

import { ArrowLeft, Bot, BookOpen, MessagesSquare, Wallet } from "lucide-react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useTranslations } from "next-intl";
import { useCallback, useEffect, useState } from "react";
import { AGENT_EVENT, AGENT_PROFILE_EVENT } from "@/components/AgentChat";
import { AgentLogo } from "@/components/AgentLogo";
import { AgentDialogs } from "@/components/AgentPanel";
import { AgentWalletDialog } from "@/components/AgentWalletDialog";
import { Hint } from "@/components/Hint";
import { PentagramIcon } from "@/components/home/PentagramIcon";
import { EmptyState, Pill, Section } from "@/components/kit/kit";
import type { Connection } from "@/components/ModelPicker";
import { useMoney } from "@/components/SettingsProvider";
import { AgentSkeleton } from "@/components/skeletons";
import { useAgo } from "@/components/useAgo";
import { suggestedModel } from "@/lib/agent/models.ts";
import { templateOf } from "@/lib/agent/templates.ts";
import { DEFAULT_MODEL } from "@/lib/agent/provider.ts";
import type { Agent } from "@/lib/agent/profile.ts";
import { shortMint } from "@/lib/format.ts";
import type { JournalEntry } from "@/lib/journal/types.ts";

interface Loaded {
  agents: Agent[];
  connection: Connection;
}

interface WalletSummary {
  available: boolean;
  wallet: { address: string; stopped: boolean } | null;
  holdings?: { usdc: number; sol: number };
}

const link = "text-sm font-bold text-primary underline-offset-4 hover:underline";

export function AgentPage({ id }: { id: string }) {
  const t = useTranslations("agents");
  const tw = useTranslations("agentWallet");
  const tj = useTranslations("journal");
  const nav = useTranslations("nav");
  const tc = useTranslations("chat");
  const tm = useTranslations("model");
  const cm = useTranslations("common");
  const money = useMoney();
  const ago = useAgo();
  const router = useRouter();
  const [loaded, setLoaded] = useState<Loaded | "failed" | null>(null);
  const [wallet, setWallet] = useState<WalletSummary | null>(null);
  const [entries, setEntries] = useState<JournalEntry[]>([]);
  const [now, setNow] = useState(0);
  const [editing, setEditing] = useState<{ agent: Agent | null } | null>(null);
  const [deleting, setDeleting] = useState<Agent | null>(null);
  const [managing, setManaging] = useState<Agent | null>(null);
  const [error, setError] = useState<string | null>(null);

  const load = useCallback(async () => {
    const res = await fetch("/api/agent", { cache: "no-store" }).catch(() => null);
    if (!res?.ok) return setLoaded("failed");
    const j = (await res.json()) as { agents: Agent[]; provider: { model: string; kind?: string } | null; wallets?: boolean; allFavorites?: boolean };
    setLoaded({ agents: j.agents, connection: { own: j.provider !== null, openrouter: j.provider?.kind === "openrouter", wallets: j.wallets === true, allFavorites: j.allFavorites === true, model: j.provider?.model ?? DEFAULT_MODEL } });
    // The wallet and the suggestions come after, so the page is not held back by the chain.
    void fetch(`/api/agent/${id}/wallet`, { cache: "no-store" }).then((r) => (r.ok ? r.json() : null)).then(setWallet).catch(() => {});
    void fetch("/api/journal", { cache: "no-store" })
      .then((r) => (r.ok ? (r.json() as Promise<{ entries: JournalEntry[] }>) : null))
      .then((body) => {
        setNow(Date.now());
        // What was traded from the wallet is in the wallet's own activity, so only suggestions are listed here.
        setEntries((body?.entries ?? []).filter((e) => e.agentId === id && !e.key.startsWith("wallet:")).slice(0, 5));
      })
      .catch(() => {});
  }, [id]);

  useEffect(() => {
    void Promise.resolve().then(load);
  }, [load]);

  const back = (
    <Link href="/agents" className="-mb-2 inline-flex h-9 w-fit items-center gap-2 text-sm font-bold text-muted-foreground transition-colors hover:text-foreground">
      <ArrowLeft className="size-4" aria-hidden /> {nav("agents")}
    </Link>
  );
  if (loaded === null) return <AgentSkeleton />;
  const agent = loaded === "failed" ? null : loaded.agents.find((a) => a.id === id);
  if (loaded === "failed" || !agent) {
    return (
      <div className="flex max-w-3xl flex-col gap-6">
        {back}
        <EmptyState icon={Bot} title={loaded === "failed" ? t("loadFailed") : tc("notFound")} />
      </div>
    );
  }

  const favorite = templateOf(agent.logo);
  const details: [string, string][] = [
    ...(favorite ? [[t("templatesTitle"), t(`templates.${favorite.id}`)] as [string, string]] : []),
    [t("howItSpeaks"), t("toneLine", { label: t(`tone.${agent.tone}`), text: t(`toneText.${agent.tone}`) })],
    [t("model"), agent.model ? (suggestedModel(agent.model)?.name ?? agent.model) : tm("accountDefault")],
    [t("notesTitle"), agent.personality || t("noNotes")],
    [t("status"), agent.asleep ? t("sleepMode") : t("awake")],
  ];

  return (
    <div className="flex max-w-3xl flex-col gap-6">
      {back}
      {error && <p role="alert" className="border border-destructive/50 bg-destructive/10 px-3.5 py-3 text-sm font-bold">{error}</p>}

      <header className="flex flex-wrap items-center gap-4">
        <AgentLogo logo={agent.logo} size={80} always={!agent.asleep} />
        <div className="flex min-w-0 flex-1 flex-col gap-1.5">
          <div className="flex flex-wrap items-center gap-2.5">
            <h1 className="truncate font-heading text-3xl font-medium tracking-tight">{agent.name}</h1>
            {favorite && (
              <Hint text={t("favorite")} className="inline-flex items-center text-primary">
                <PentagramIcon className="size-6" />
                <span className="sr-only">{t("favorite")}</span>
              </Hint>
            )}
            {agent.isDefault && !agent.asleep && <Pill tone="good">{t("default")}</Pill>}
            {agent.asleep && <Pill>{t("sleepMode")}</Pill>}
          </div>
        </div>
        <div className="flex w-full items-center gap-4 sm:w-auto">
          {!agent.asleep && (
            <button type="button" onClick={() => window.dispatchEvent(new CustomEvent(AGENT_EVENT, { detail: { id } }))} className="cut-btn cut-btn-solid inline-flex h-11 flex-1 items-center justify-center gap-2 px-6 text-sm font-bold sm:flex-none">
              <MessagesSquare className="size-4" aria-hidden /> {t("chatWith", { name: agent.name })}
            </button>
          )}
          <button type="button" onClick={() => setEditing({ agent })} className={link}>{cm("edit")}</button>
        </div>
      </header>

      <Section icon={Bot} title={t("details")}>
        <dl>
          {details.map(([label, value]) => (
            <div key={label} className="flex flex-col gap-1 border-b border-border/60 px-4 py-3 last:border-b-0 sm:flex-row sm:gap-4">
              <dt className="shrink-0 text-xs text-muted-foreground sm:w-36 sm:pt-0.5">{label}</dt>
              <dd className="min-w-0 whitespace-pre-line text-sm leading-relaxed text-pretty">{value}</dd>
            </div>
          ))}
        </dl>
      </Section>

      {wallet?.available && (
        <Section icon={Wallet} title={tw("title", { name: agent.name })} info={tw("sectionInfo")} action={<button type="button" onClick={() => setManaging(agent)} className={link}>{wallet.wallet ? tw("manage") : tw("create")}</button>}>
          {wallet.wallet ? (
            <div className="flex items-end justify-between gap-3 px-4 py-4">
              <div className="flex flex-col gap-1">
                <span className="text-xs text-muted-foreground">{tw("balance")}</span>
                <span className="font-heading text-3xl font-medium tabular-nums">{money(wallet.holdings?.usdc ?? 0, "USD")}</span>
                <span className="text-xs text-muted-foreground">{tw("feeSol", { sol: (wallet.holdings?.sol ?? 0).toFixed(4) })} · {shortMint(wallet.wallet.address)}</span>
              </div>
              <Pill tone={wallet.wallet.stopped ? undefined : "good"}>{wallet.wallet.stopped ? tw("stopped") : tw("trading")}</Pill>
            </div>
          ) : (
            <p className="px-4 py-4 text-sm text-muted-foreground">{tw("noWallet")}</p>
          )}
        </Section>
      )}

      <Section icon={BookOpen} title={tj("title")} action={<Link href="/journal" className={link}>{nav("journal")}</Link>}>
        {entries.length === 0 ? (
          <p className="px-4 py-4 text-sm text-muted-foreground">{tj("empty")}</p>
        ) : (
          <ul>
            {entries.map((e) => (
              <li key={e.id} className="flex flex-wrap items-center justify-between gap-2 border-b border-border/60 px-4 py-3 last:border-b-0">
                <span className="min-w-0 text-sm font-bold">{e.summary}</span>
                <span className="flex items-center gap-2 text-xs text-muted-foreground"><Pill>{tj(`status.${e.status}`)}</Pill>{ago(e.createdAt / 1000, now / 1000)}</span>
              </li>
            ))}
          </ul>
        )}
      </Section>

      <AgentWalletDialog agent={managing} onClose={() => { setManaging(null); void load(); }} />
      <AgentDialogs agents={loaded.agents} connection={loaded.connection} editing={editing} deleting={deleting} onEditing={setEditing} onDeleting={setDeleting} onSaved={() => { setEditing(null); window.dispatchEvent(new Event(AGENT_PROFILE_EVENT)); void load(); }} onDeleted={() => { window.dispatchEvent(new Event(AGENT_PROFILE_EVENT)); router.push("/agents"); }} onError={setError} />
    </div>
  );
}
