"use client";

import { ArrowLeft, Check, ChevronDown, Ellipsis, MessagesSquare } from "lucide-react";
import Link from "next/link";
import { useRouter, useSearchParams } from "next/navigation";
import { useTranslations } from "next-intl";
import { useEffect, useState } from "react";
import { chatHandoff } from "@/lib/chatHandoff.ts";
import { AGENT_PROFILE_EVENT, ChatThread, type Turn } from "@/components/AgentChat";
import { AgentDialogs } from "@/components/AgentPanel";
import type { Connection } from "@/components/ModelPicker";
import { DEFAULT_MODEL } from "@/lib/agent/provider.ts";
import { AgentLogo } from "@/components/AgentLogo";
import { EmptyState } from "@/components/kit/kit";
import { MarkLoader } from "@/components/MarkLoader";
import { PageHeader } from "@/components/shell/PageHeader";
import { Popover, PopoverContent, PopoverTrigger } from "@/components/ui/popover";
import { Skeleton } from "@/components/ui/skeleton";
import type { Agent } from "@/lib/agent/profile.ts";
import { cn } from "@/lib/utils";

/** The way back to where the chat was started from. */
function Back() {
  const nav = useTranslations("nav");
  const summon = useTranslations("summon");
  const altar = useSearchParams().get("from") === "altar";
  return (
    <Link href={altar ? "/home" : "/agents"} className="-mb-4 inline-flex h-9 w-fit items-center gap-2 text-sm font-bold text-muted-foreground transition-colors hover:text-foreground">
      <ArrowLeft className="size-4" aria-hidden /> {altar ? summon("back") : nav("agents")}
    </Link>
  );
}

/** A box tall enough to chat in, whatever the screen: it fills what is left under the screen's title and stops short of the bottom, so the box (and the input inside it) is whole on the first screen. */
const BOX = "flex h-[calc(100dvh-17rem)] min-h-[26rem] flex-col border border-border bg-card sm:h-[calc(100dvh-16rem)]";

/** One CoTrader's chat as a screen of its own, inside the app (the sidebar and header stay). It shows the saved conversation with that CoTrader. */
export function AgentChatWindow({ id }: { id: string }) {
  const t = useTranslations("pages");
  const tc = useTranslations("chat");
  const ta = useTranslations("agents");
  const cm = useTranslations("common");
  const router = useRouter();
  const [state, setState] = useState<{ agents: Agent[]; connection: Connection } | "loading" | "failed">("loading");
  const [version, setVersion] = useState(0);
  const [menu, setMenu] = useState(false);
  const [switching, setSwitching] = useState(false);
  const [editing, setEditing] = useState<{ agent: Agent | null } | null>(null);
  const [deleting, setDeleting] = useState<Agent | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [waking, setWaking] = useState(false);
  const [turns, setTurns] = useState<Turn[]>(() => chatHandoff.peek(id)?.turns ?? []);
  const [ask, setAsk] = useState(() => chatHandoff.peek(id)?.ask ?? null);
  const [left, setLeft] = useState<number | null>(null);
  const [text, setText] = useState("");

  // The conversation had so far, brought back once.
  useEffect(() => {
    let alive = true;
    fetch(`/api/agent/${id}/messages`, { cache: "no-store" })
      .then((r) => (r.ok ? r.json() : null))
      .then((m: { messages?: Turn[] } | null) => alive && m?.messages?.length && setTurns((t) => (t.length > 0 ? t : m.messages!)))
      .catch(() => {});
    return () => {
      alive = false;
    };
  }, [id]);

  useEffect(() => {
    let alive = true;
    fetch("/api/agent", { cache: "no-store" })
      .then(async (r) => {
        if (!r.ok) throw new Error("failed");
        const j = (await r.json()) as { agents: Agent[]; left: number; provider: { model: string; kind?: string } | null; wallets?: boolean; allFavorites?: boolean };
        return { agents: j.agents, left: j.provider ? null : j.left, connection: { own: j.provider !== null, openrouter: j.provider?.kind === "openrouter", wallets: j.wallets === true, allFavorites: j.allFavorites === true, model: j.provider?.model ?? DEFAULT_MODEL } };
      })
      .then((next) => {
        if (!alive) return;
        setLeft(next.left);
        setState({ agents: next.agents, connection: next.connection });
      })
      .catch(() => alive && setState("failed"));
    return () => {
      alive = false;
    };
  }, [id, version]);

  if (state === "loading") {
    return (
      <div className="flex flex-col gap-8" role="status" aria-label={tc("opening")}>
        <Back />
        <div className="flex flex-col gap-2">
          <Skeleton className="h-9 w-64" />
          <Skeleton className="h-4 w-80 max-w-full" />
        </div>
        <div className={BOX}>
          <div className="flex items-center gap-3 border-b border-border px-4 py-3">
            <Skeleton className="size-8" />
            <Skeleton className="h-4 w-32" />
          </div>
          <div className="flex flex-1 flex-col gap-3 p-4">
            <Skeleton className="h-4 w-3/4" />
            <Skeleton className="h-9 w-56" />
            <Skeleton className="h-9 w-64" />
          </div>
          <Skeleton className="m-3 h-11" />
        </div>
      </div>
    );
  }
  const agent = state === "failed" ? null : (state.agents.find((a) => a.id === id) ?? null);
  if (state === "failed" || !agent) {
    return (
      <div className="flex flex-col gap-8">
        <Back />
        <PageHeader title={t("chat")}>{t("chatIntro")}</PageHeader>
        <div className="border border-border bg-secondary">
          <EmptyState icon={MessagesSquare} title={state === "failed" ? tc("openFailed") : tc("notFound")} action={<Link href="/agents" className="cut-btn cut-btn-solid inline-flex h-11 items-center px-6 text-sm font-bold">{tc("goToAgents")}</Link>}>
            {state === "failed" ? tc("refresh") : tc("maybeDeleted")}
          </EmptyState>
        </div>
      </div>
    );
  }

  const others = state.agents.filter((a) => a.id !== agent.id);
  const refresh = () => {
    setVersion((v) => v + 1);
    window.dispatchEvent(new Event(AGENT_PROFILE_EVENT));
  };
  async function makeDefault() {
    setError(null);
    try {
      const res = await fetch(`/api/agent/${agent!.id}/default`, { method: "POST" });
      if (!res.ok) throw new Error("failed");
      refresh();
    } catch {
      setError(ta("defaultFailed"));
    }
  }
  async function wake() {
    setWaking(true);
    setError(null);
    try {
      const res = await fetch(`/api/agent/${agent!.id}`, { method: "PUT", headers: { "content-type": "application/json" }, body: JSON.stringify({ name: agent!.name, tone: agent!.tone, personality: agent!.personality, logo: agent!.logo, asleep: false }) });
      if (!res.ok) throw new Error("failed");
      refresh();
    } catch {
      setError(tc("wakeFailed"));
    } finally {
      setWaking(false);
    }
  }
  const items: { label: string; run: () => void; show: boolean; danger?: boolean }[] = [
    { label: tc("settings"), run: () => router.push("/settings?highlight=cotrader"), show: true },
    { label: cm("edit"), run: () => setEditing({ agent }), show: true },
    { label: ta("makeDefault"), run: () => void makeDefault(), show: !agent.isDefault && !agent.asleep && state.agents.length > 1 },
    { label: cm("delete"), run: () => setDeleting(agent), show: true, danger: true },
  ];
  return (
    <div className="flex flex-col gap-8">
      <Back />
      <PageHeader title={t("chatWith", { name: agent.name })}>{t("chatWithIntro")}</PageHeader>
      <section aria-label={tc("chatWith", { name: agent.name })} className={BOX}>
        <header className="flex items-center gap-3 border-b border-border px-4 py-3">
          {others.length > 0 ? (
            // With several CoTraders the name is the way to change which one is talking, as in the chat windows.
            <Popover open={switching} onOpenChange={setSwitching}>
              <PopoverTrigger asChild>
                <button type="button" aria-label={tc("talkingTo", { name: agent.name })} className="flex min-w-0 flex-1 items-center gap-3 text-left">
                  <AgentLogo logo={agent.logo} size={32} />
                  <span className="min-w-0 flex-1">
                    <span className="flex items-center gap-1 text-sm font-bold">
                      <span className="truncate">{agent.name}</span>
                      <ChevronDown className={cn("size-3.5 shrink-0 text-muted-foreground transition-transform", switching && "rotate-180")} aria-hidden />
                    </span>
                    {left !== null && <span className="block truncate text-xs text-muted-foreground">{tc("msgsLeft", { count: left })}</span>}
                  </span>
                </button>
              </PopoverTrigger>
              <PopoverContent align="start" className="w-64 gap-0 rounded-none border border-border bg-card p-1 shadow-none ring-0">
                {state.agents.map((a) => (
                  <button key={a.id} type="button" onClick={() => { setSwitching(false); if (a.id !== agent.id) router.push(`/chat/${a.id}${window.location.search}`); }} className={cn("flex h-12 w-full items-center gap-3 px-2 text-left text-sm transition-colors hover:bg-secondary", a.id === agent.id && "bg-secondary")}>
                    <AgentLogo logo={a.logo} size={32} />
                    <span className="min-w-0 flex-1 truncate font-bold">{a.name}</span>
                    {a.id === agent.id && <Check className="size-4 shrink-0 text-primary" aria-hidden />}
                  </button>
                ))}
              </PopoverContent>
            </Popover>
          ) : (
            <>
              <AgentLogo logo={agent.logo} size={32} />
              <div className="min-w-0 flex-1">
                <h2 className="truncate text-sm font-bold">{agent.name}</h2>
                {left !== null && <p className="truncate text-xs text-muted-foreground">{tc("msgsLeft", { count: left })}</p>}
              </div>
            </>
          )}
          <Popover open={menu} onOpenChange={setMenu}>
            <PopoverTrigger asChild>
              <button type="button" aria-label={ta("optionsFor", { name: agent.name })} className="grid size-9 shrink-0 place-items-center border border-transparent text-muted-foreground transition-colors hover:border-border hover:text-foreground aria-expanded:border-border aria-expanded:text-foreground">
                <Ellipsis className="size-5" aria-hidden />
              </button>
            </PopoverTrigger>
            <PopoverContent align="end" className="w-60 gap-0 rounded-none border border-border bg-card p-1 shadow-none ring-0">
              {items.filter((o) => o.show).map((o) => (
                <button key={o.label} type="button" onClick={() => { setMenu(false); o.run(); }} className={cn("flex h-10 w-full items-center px-3 text-left text-sm transition-colors hover:bg-secondary", o.danger && "text-destructive")}>
                  {o.label}
                </button>
              ))}
            </PopoverContent>
          </Popover>
        </header>
        {error && <p role="alert" className="border-b border-destructive/50 bg-destructive/10 px-4 py-2 text-sm font-bold">{error}</p>}
        {agent.asleep ? (
          <div className="flex flex-1 items-center justify-center">
            <EmptyState icon={MessagesSquare} title={tc("asleepTitle", { name: agent.name })} action={<button type="button" onClick={() => void wake()} disabled={waking} className="cut-btn cut-btn-solid inline-flex h-11 items-center gap-2 px-6 text-sm font-bold disabled:opacity-60">{waking && <MarkLoader className="size-4" />} {tc("wake")}</button>}>
              {tc("asleepText")}
            </EmptyState>
          </div>
        ) : (
          <ChatThread agentId={agent.id} name={agent.name} logo={agent.logo} turns={turns} onTurns={setTurns} text={text} onText={setText} left={left} onLeft={setLeft} ask={ask} onAsked={() => { chatHandoff.clear(); setAsk(null); }} onSetup={() => router.push("/agents?setup=chat")} />
        )}
      </section>
      <AgentDialogs agents={state.agents} connection={state.connection} editing={editing} deleting={deleting} onEditing={setEditing} onDeleting={setDeleting} onSaved={() => { setEditing(null); refresh(); }} onDeleted={() => { window.dispatchEvent(new Event(AGENT_PROFILE_EVENT)); router.push("/agents"); }} onError={setError} />
    </div>
  );
}
