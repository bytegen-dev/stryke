import { MAX_PROPOSALS, type PaperProposal } from "./paperTrade.ts";
import { systemPrompt, type AgentProfile } from "./profile.ts";
import { runTool, TOOLS, type ToolContext, type ToolDefinition } from "./tools.ts";

/**
 * One turn of talking to the CoTrader: the person's conversation goes to the model together with the read-only tools, and the loop runs the tools it asks for until it
 * has an answer. The model is reached through `complete`, so the loop is the same for any provider and runs on the fixed answers of the tests.
 */

export interface ChatMessage {
  role: "user" | "assistant";
  content: string;
}

export interface ToolCall {
  id: string;
  name: string;
  input: unknown;
}

/** What goes to the model, in a shape no provider owns: the adapter turns it into the provider's own. */
export type Message = { role: "user"; content: string } | { role: "assistant"; content: string; calls?: ToolCall[] } | { role: "tool"; id: string; content: string };

export interface ModelRequest {
  system: string;
  messages: Message[];
  tools: ToolDefinition[];
}

/** What comes back: its words, and the tools it wants run before it can finish. */
export interface ModelTurn {
  text: string;
  calls: ToolCall[];
  /** The provider declined to answer. */
  refused?: boolean;
}

export type Complete = (request: ModelRequest) => Promise<ModelTurn>;

/** The most rounds of "ask a tool, read the answer" in one reply, so a confused model cannot loop and use up the free allowance. */
export const MAX_STEPS = 5;

export interface ChatResult {
  reply: string;
  /** The tools it looked at, in order, for the page to say what it checked. */
  looked: string[];
  /** Paper trades it suggested, for the page to show with a button to review each. Nothing has been placed. */
  proposals: PaperProposal[];
}

/** `userName` is how the person asked to be called ("" when they have not chosen one). */
export async function chat(complete: Complete, profile: AgentProfile, history: ChatMessage[], ctx: ToolContext, userName = ""): Promise<ChatResult> {
  const messages: Message[] = history.map((m) => ({ role: m.role, content: m.content }));
  const looked: string[] = [];
  const proposals: PaperProposal[] = [];
  // A suggestion is only kept, never carried out; the same one twice is one, and a reply carries only a few.
  const tools: ToolContext = {
    ...ctx,
    propose: (p) => {
      if (proposals.some((q) => q.side === p.side && q.mint === p.mint && q.amount === p.amount)) return true;
      if (proposals.length >= MAX_PROPOSALS) return false;
      proposals.push(p);
      return true;
    },
  };
  const system = systemPrompt(profile, userName);
  for (let step = 0; step < MAX_STEPS; step++) {
    const turn = await complete({ system, messages, tools: TOOLS });
    if (turn.refused) return { reply: "I can't help with that one. Ask me about your wallets, positions, trades or alerts.", looked, proposals };
    if (turn.calls.length === 0) return { reply: turn.text.trim() || "I have nothing to add to that.", looked, proposals };
    messages.push({ role: "assistant", content: turn.text, calls: turn.calls });
    for (const call of turn.calls) {
      looked.push(call.name);
      messages.push({ role: "tool", id: call.id, content: await runTool(call.name, call.input, tools) });
    }
  }
  return { reply: "That took more looking than I can do in one go. Try asking about one wallet or one thing at a time.", looked, proposals };
}
