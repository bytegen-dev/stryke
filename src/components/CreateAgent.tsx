"use client";

import { useEffect, useState } from "react";
import { AGENT_PROFILE_EVENT } from "@/components/AgentChat";
import { AgentDialogs } from "@/components/AgentPanel";
import { DEFAULT_MODEL } from "@/lib/agent/provider.ts";
import type { Agent } from "@/lib/agent/profile.ts";
import { pushToast } from "@/lib/toasts.ts";
import type { Connection } from "@/components/ModelPicker";

/** Sent to make a CoTrader from whatever screen the person is on. */
export const CREATE_AGENT_EVENT = "replay:create-agent";
export const openCreateAgent = () => window.dispatchEvent(new Event(CREATE_AGENT_EVENT));

/** The dialog that makes a CoTrader, ready on any screen that asks for it, so nobody is taken away from where they are. */
export function CreateAgent() {
  const [state, setState] = useState<{ agents: Agent[]; connection: Connection } | null>(null);
  const [editing, setEditing] = useState<{ agent: Agent | null } | null>(null);

  useEffect(() => {
    const open = async () => {
      try {
        const res = await fetch("/api/agent", { cache: "no-store" });
        if (!res.ok) return;
        const j = (await res.json()) as { agents: Agent[]; max: number; provider: { model: string; kind?: string } | null; wallets?: boolean; allFavorites?: boolean };
        if (j.agents.length >= j.max) return;
        setState({ agents: j.agents, connection: { own: j.provider !== null, openrouter: j.provider?.kind === "openrouter", wallets: j.wallets === true, allFavorites: j.allFavorites === true, model: j.provider?.model ?? DEFAULT_MODEL } });
        setEditing({ agent: null });
      } catch {
        // Nothing to open; the CoTraders screen says what went wrong.
      }
    };
    window.addEventListener(CREATE_AGENT_EVENT, open);
    return () => window.removeEventListener(CREATE_AGENT_EVENT, open);
  }, []);

  if (!state) return null;
  return (
    <AgentDialogs
      agents={state.agents}
      connection={state.connection}
      editing={editing}
      deleting={null}
      onEditing={setEditing}
      onDeleting={() => undefined}
      onSaved={() => {
        setEditing(null);
        window.dispatchEvent(new Event(AGENT_PROFILE_EVENT));
      }}
      onDeleted={() => undefined}
      onError={(message) => pushToast({ id: `create:${Date.now()}`, title: message, body: "", tone: "bad", kind: "info", silent: true })}
    />
  );
}
