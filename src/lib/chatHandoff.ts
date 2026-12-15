import type { AgentAsk, Turn } from "@/components/AgentChat";

/** What the Altar hands to a CoTrader's chat screen as it sends the person there: the conversation so far and what they just said. Held only until it is sent. */
type Handoff = { agentId: string; turns: Turn[]; ask: AgentAsk | null };

let held: Handoff | null = null;

export const chatHandoff = {
  put: (next: Handoff) => void (held = next),
  peek: (agentId: string) => (held?.agentId === agentId ? held : null),
  clear: () => void (held = null),
};
