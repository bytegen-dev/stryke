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
/**
 * The model a person's own OpenRouter account starts on (they are billed, a fraction of a cent for a normal answer): quick, and reliable at calling tools, which the free shared
 * model is not. A person who connected earlier keeps the model they have.
 */
export const RECOMMENDED_MODEL = "anthropic/claude-haiku-5.5";

/** Free models with tools that OpenRouter moves on to when the chosen free one is down or full, so an answer still comes. */
export const FREE_FALLBACKS = ["z-ai/glm-5.3:free", "nvidia/nemotron-3.5-lightning:free"];
const PASSING = new Set([0, 429, 500, 502, 503, 504]);

export interface ProviderConfig {
  apiKey: string;
  baseUrl: string;
  model: string;
  /** Fast mode: the model thinks as little as it can and answers briefly. */
  fast?: boolean;
}

/** What fast mode adds to the instructions. */
export const FAST_NOTE = "Fast mode is on: answer in a few short sentences, lead with the answer, and skip anything the person did not ask for.";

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
  return { text: inline.text, calls: inline.calls, ...(choice.finish_reason === "length" && inline.calls.length === 0 ? { truncated: true } : {}) };
}

/**
 * Passes on the words of a streamed answer as they come, except any that start a `<tool_call>` (some models write their tool calls into the text): those, and the start of
 * one that has not finished arriving, are held back, so the person never sees the tag.
 */
export function textGate(onText: (delta: string) => void): (delta: string) => void {
  const TAG = "<tool_call>";
  let full = "";
  let sent = 0;
  return (delta) => {
    full += delta;
    const at = full.indexOf("<tool_call");
    let safe = at >= 0 ? at : full.length;
    if (at < 0) {
      for (let n = Math.min(TAG.length - 1, full.length); n > 0; n--) {
        if (TAG.startsWith(full.slice(-n))) {
          safe = full.length - n;
          break;
        }
      }
    }
    if (safe > sent) {
      onText(full.slice(sent, safe));
      sent = safe;
    }
  };
}

/** A streamed answer (server-sent events) read to its end and put back together as the one answer `fromWire` reads, calling `onText` with each piece of its words. */
export async function readStream(body: ReadableStream<Uint8Array>, onText?: (delta: string) => void): Promise<unknown> {
  const reader = body.getReader();
  const decoder = new TextDecoder();
  const gate = onText ? textGate(onText) : null;
  let buffer = "";
  let content = "";
  let finish: string | undefined;
  const calls: { id?: string; name?: string; args: string }[] = [];

  const read = (raw: string) => {
    const line = raw.trim();
    if (!line.startsWith("data:")) return;
    const data = line.slice(5).trim();
    if (!data || data === "[DONE]") return;
    let json: { error?: { code?: unknown }; choices?: { finish_reason?: string; delta?: { content?: unknown; tool_calls?: { index?: number; id?: string; function?: { name?: string; arguments?: string } }[] } }[] };
    try {
      json = JSON.parse(data);
    } catch {
      return;
    }
    // A provider that fails part way says so in the stream.
    if (json.error) throw new ProviderError(typeof json.error.code === "number" ? json.error.code : 502, "the stream ended with an error");
    const choice = json.choices?.[0];
    if (!choice) return;
    if (choice.finish_reason) finish = choice.finish_reason;
    const delta = choice.delta;
    if (typeof delta?.content === "string" && delta.content) {
      content += delta.content;
      gate?.(delta.content);
    }
    for (const c of delta?.tool_calls ?? []) {
      const call = (calls[c.index ?? 0] ??= { args: "" });
      if (c.id) call.id = c.id;
      if (c.function?.name && !call.name) call.name = c.function.name;
      if (c.function?.arguments) call.args += c.function.arguments;
    }
  };

  try {
    for (;;) {
      const { done, value } = await reader.read();
      if (done) break;
      buffer += decoder.decode(value, { stream: true });
      const lines = buffer.split("\n");
      buffer = lines.pop() ?? "";
      for (const l of lines) read(l);
    }
    read(buffer);
  } catch (e) {
    throw e instanceof ProviderError ? e : new ProviderError(0);
  }
  return {
    choices: [{ finish_reason: finish, message: { content, tool_calls: calls.filter((c) => c?.name).map((c) => ({ id: c.id, function: { name: c.name, arguments: c.args } })) } }],
  };
}

/**
 * The model reached through a chat-completions endpoint. With `onText` the answer is streamed and its words are passed on as they arrive; the result is the same either way.
 * Throws `ProviderError` when it answers with an error, and when it cannot be reached or is too slow.
 */
export function openAiCompatible(config: ProviderConfig, fetcher: typeof fetch = fetch): Complete {
  const once = ask(config, fetcher);
  return async (request, onText) => {
    let said = false;
    const hear = onText && ((delta: string) => ((said = true), onText(delta)));
    try {
      return await once(request, hear);
    } catch (e) {
      // A passing failure is tried once more, unless the person has already seen some of the answer.
      if (said || !(e instanceof ProviderError) || !PASSING.has(e.status)) throw e;
      await new Promise((r) => setTimeout(r, 800));
      return once(request, hear);
    }
  };
}

function ask(config: ProviderConfig, fetcher: typeof fetch): Complete {
  return async (request: ModelRequest, onText?: (delta: string) => void) => {
    let res: Response;
    try {
      res = await fetcher(`${config.baseUrl}/chat/completions`, {
        method: "POST",
        headers: { "content-type": "application/json", authorization: `Bearer ${config.apiKey}` },
        body: JSON.stringify({
          model: config.model,
          ...(new URL(config.baseUrl).hostname.endsWith("openrouter.ai") && config.model.endsWith(":free") ? { models: [config.model, ...FREE_FALLBACKS.filter((m) => m !== config.model)].slice(0, 3) } : {}),
          // Room for the answer after a model that thinks first has used some: with too little, a long answer stops in the middle of a word.
          max_tokens: config.fast ? 1024 : 4096,
          temperature: 0.4,
          // On OpenRouter a thinking model is asked to think briefly: lookups and plain answers do not need more, and every second spent thinking is a second of waiting.
          ...(new URL(config.baseUrl).hostname.endsWith("openrouter.ai") ? { reasoning: { effort: config.fast ? "low" : "medium" } } : {}),
          ...(onText ? { stream: true } : {}),
          messages: toWire(config.fast ? `${request.system}\n\n${FAST_NOTE}` : request.system, request.messages),
          tools: request.tools.map((t) => ({ type: "function", function: { name: t.name, description: t.description, parameters: t.input_schema } })),
        }),
        signal: AbortSignal.timeout(45_000),
      });
    } catch {
      throw new ProviderError(0);
    }
    if (!res.ok) throw new ProviderError(res.status, (await res.text().catch(() => "")).replace(/\s+/g, " ").slice(0, 300));
    // A provider that ignores `stream` answers with plain JSON: read that the usual way.
    if (onText && res.body && (res.headers.get("content-type") ?? "").includes("text/event-stream")) return fromWire(await readStream(res.body, onText));
    return fromWire(await res.json().catch(() => null));
  };
}
