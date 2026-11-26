"use client";

import Link from "next/link";
import { useEffect, useState } from "react";
import { AgentLogo } from "@/components/AgentLogo";
import { ChatThread, type Turn } from "@/components/AgentChat";
import { MarkLoader } from "@/components/MarkLoader";

interface Mine {
  id: string;
  name: string;
  logo: string;
}

/** One CoTrader's chat filling its own window. It starts a conversation of its own: the panel's is not carried over. */
export function AgentChatWindow({ id }: { id: string }) {
  const [state, setState] = useState<{ agent: Mine | null } | "loading" | "signed-out" | "failed">("loading");
  const [turns, setTurns] = useState<Turn[]>([]);
  const [left, setLeft] = useState<number | null>(null);
  const [text, setText] = useState("");

  useEffect(() => {
    let alive = true;
    fetch("/api/agent", { cache: "no-store" })
      .then(async (r) => {
        if (r.status === 401) return "signed-out" as const;
        if (!r.ok) throw new Error("failed");
        const j = (await r.json()) as { agents: Mine[]; left: number };
        return { agent: j.agents.find((a) => a.id === id) ?? null, left: j.left };
      })
      .then((next) => {
        if (!alive) return;
        if (typeof next === "object") setLeft(next.left);
        setState(typeof next === "object" ? { agent: next.agent } : next);
      })
      .catch(() => alive && setState("failed"));
    return () => {
      alive = false;
    };
  }, [id]);

  if (state === "loading") {
    return (
      <div className="grid min-h-dvh place-items-center" role="status" aria-label="Opening the chat">
        <MarkLoader className="size-6" />
      </div>
    );
  }
  if (state === "signed-out" || state === "failed" || !state.agent) {
    return (
      <div className="mx-auto flex min-h-dvh max-w-sm flex-col items-center justify-center gap-3 px-4 text-center">
        <h1 className="font-heading text-xl font-medium">{state === "signed-out" ? "Sign in to chat" : state === "failed" ? "The chat couldn't be opened" : "That CoTrader wasn't found"}</h1>
        <p className="text-sm text-muted-foreground">{state === "signed-out" ? "Connect your wallet in the app, then open the chat again." : state === "failed" ? "Refresh to try again." : "It may have been deleted."}</p>
        <Link href="/agents" className="text-sm font-bold underline underline-offset-4 hover:text-primary">
          Go to Agents
        </Link>
      </div>
    );
  }

  const { agent } = state;
  return (
    <main className="mx-auto flex h-dvh w-full max-w-2xl flex-col border-x border-border bg-card/80">
      <header className="flex items-center gap-3 border-b border-border px-4 py-3">
        <AgentLogo logo={agent.logo} size={32} />
        <div className="min-w-0 flex-1">
          <h1 className="truncate text-sm font-bold">{agent.name}</h1>
          {left !== null && <p className="truncate text-xs text-muted-foreground">{`${left} message${left === 1 ? "" : "s"} left today`}</p>}
        </div>
      </header>
      <ChatThread agentId={agent.id} name={agent.name} turns={turns} onTurns={setTurns} text={text} onText={setText} left={left} onLeft={setLeft} />
    </main>
  );
}
