import type { Complete, Message, ModelRequest, ModelTurn, ToolCall } from "./chat.ts";

/**
 * Where the CoTrader's words come from. Any service that speaks the common chat-completions format with tools will do, so the model can be changed without touching
 * the app. The default is a free model on OpenRouter (an NVIDIA Nemotron: the free Hermes one there was withdrawn, and the Hermes that is left does not take tools): it
 * needs an OpenRouter key (free to make) and costs nothing per message. Free models come and go, so a person can name another one in Chat connection.
 *
 *   AGENT_API_KEY    the provider's key; OPENROUTER_API_KEY is read too. Without one the chat says it is not available.
 *   AGENT_BASE_URL   default https://openrouter.ai/api/v1. The Nous Portal is https://inference-api.nousresearch.com/v1.
 *   AGENT_MODEL      default nvidia/nemotron-3-ultra-550b-a55b:free.
 */

export const DEFAULT_BASE_URL = "https://openrouter.ai/api/v1";
/** OpenRouter, where "Connect OpenRouter" sends the chat of a person who connects their own account there. */
export const OPENROUTER_URL = DEFAULT_BASE_URL;
export const DEFAULT_MODEL = "nvidia/nemotron-3-ultra-550b-a55b:free";

export interface ProviderConfig {
  apiKey: string;
  baseUrl: string;
  model: string;
}

/** The provider settings from the environment, or null when there is no key (the chat is then not available). */
export function providerFromEnv(env: Record<string, string | undefined> = process.env): ProviderConfig | null {
  const apiKey = (env.AGENT_API_KEY || env.OPENROUTER_API_KEY || "").trim();
  if (!apiKey) return null;
  return { apiKey, baseUrl: (env.AGENT_BASE_URL?.trim() || DEFAULT_BASE_URL).replace(/\/+$/, ""), model: env.AGENT_MODEL?.trim() || DEFAULT_MODEL };
}

/** The provider answered with an error, or could not be reached. `status` is its HTTP status, or 0. */
export class ProviderError extends Error {
  status: number;
  /** The start of what the provider said was wrong (its own words, never what was sent), for the server's log. */
  detail: string;
  constructor(status: number, detail = "") {
    super(`the model provider answered ${status}`);
    this.status = status;
    this.detail = detail;
  }
}

type Wire = { role: string; content: string | null; tool_calls?: { id: string; type: "function"; function: { name: string; arguments: string } }[]; tool_call_id?: string };

/** The conversation in the provider's shape: the system line first, an answer that asked for tools carrying its calls, and each tool's result as its own message. */
export function toWire(system: string, messages: Message[]): Wire[] {
  const out: Wire[] = [{ role: "system", content: system }];
  for (const m of messages) {
    if (m.role === "tool") out.push({ role: "tool", tool_call_id: m.id, content: m.content });
    else if (m.role === "assistant" && m.calls?.length) out.push({ role: "assistant", content: m.content || null, tool_calls: m.calls.map((c) => ({ id: c.id, type: "function", function: { name: c.name, arguments: JSON.stringify(c.input ?? {}) } })) });
    else out.push({ role: m.role, content: m.content });
  }
  return out;
}

const parseJson = (s: unknown): unknown => {
  if (typeof s !== "string") return s ?? {};
  try {
    return JSON.parse(s);
  } catch {
    return {};
  }
};

/**
 * Hermes models are trained to ask for a tool by writing <tool_call>{"name": ..., "arguments": {...}}</tool_call>. A provider that understands this turns it into a proper
 * tool call; one that does not leaves it in the text. This reads those out, so the tools work either way, and returns the words without them.
 */
export function readInlineCalls(text: string): { text: string; calls: ToolCall[] } {
  const calls: ToolCall[] = [];
  const stripped = text.replace(/<tool_call>\s*([\s\S]*?)\s*<\/tool_call>/g, (_all, body: string) => {
    const j = parseJson(body) as { name?: unknown; arguments?: unknown };
    if (typeof j.name === "string") calls.push({ id: `inline_${calls.length}`, name: j.name, input: parseJson(j.arguments) });
    return "";
  });
  return { text: stripped.trim(), calls };
}

/** Turns the provider's answer into what the loop reads. */
export function fromWire(body: unknown): ModelTurn {
  const choice = (body as { choices?: { finish_reason?: string; message?: { content?: unknown; tool_calls?: { id?: string; function?: { name?: string; arguments?: unknown } }[] } }[] })?.choices?.[0];
  if (!choice?.message) return { text: "", calls: [] };
  if (choice.finish_reason === "content_filter") return { text: "", calls: [], refused: true };
  const content = typeof choice.message.content === "string" ? choice.message.content : "";
  const calls: ToolCall[] = (choice.message.tool_calls ?? []).flatMap((c, i) => (c.function?.name ? [{ id: c.id || `call_${i}`, name: c.function.name, input: parseJson(c.function.arguments) }] : []));
  if (calls.length > 0) return { text: content, calls };
  const inline = readInlineCalls(content);
  return { text: inline.text, calls: inline.calls };
}

/** The model reached through a chat-completions endpoint. Throws `ProviderError` when it answers with an error, and when it cannot be reached or is too slow. */
export function openAiCompatible(config: ProviderConfig, fetcher: typeof fetch = fetch): Complete {
  return async (request: ModelRequest) => {
    let res: Response;
    try {
      res = await fetcher(`${config.baseUrl}/chat/completions`, {
        method: "POST",
        headers: { "content-type": "application/json", authorization: `Bearer ${config.apiKey}` },
        body: JSON.stringify({
          model: config.model,
          max_tokens: 1024,
          temperature: 0.4,
          messages: toWire(request.system, request.messages),
          tools: request.tools.map((t) => ({ type: "function", function: { name: t.name, description: t.description, parameters: t.input_schema } })),
        }),
        signal: AbortSignal.timeout(45_000),
      });
    } catch {
      throw new ProviderError(0);
    }
    if (!res.ok) throw new ProviderError(res.status, (await res.text().catch(() => "")).replace(/\s+/g, " ").slice(0, 300));
    return fromWire(await res.json().catch(() => null));
  };
}
