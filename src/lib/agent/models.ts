/**
 * The models a CoTrader can be set to. A CoTrader keeps one model id of its own, or none, and then uses what the account's chat connection uses. The list below is only a
 * shortcut: any id the provider knows can be typed in.
 */

export interface SuggestedModel {
  /** The name of its note in the language files (messages/*.json, "model"). The note here is the English one. */
  key: string;
  id: string;
  name: string;
  /** One plain line on what it is good for. */
  note: string;
}

/** OpenRouter's ids. */
export const SUGGESTED_MODELS: SuggestedModel[] = [
  { key: "haiku", id: "anthropic/claude-haiku-5.5", name: "Claude Haiku 5.5", note: "Fast and low cost. Good at looking things up." },
  { key: "sonnet", id: "anthropic/claude-sonnet-5.5", name: "Claude Sonnet 5.5", note: "Slower and costs more. Better with long, careful answers." },
  { key: "opus", id: "anthropic/claude-opus-5.5", name: "Claude Opus 5.5", note: "The most capable of these, and the most expensive." },
  { key: "gemini", id: "google/gemini-3.8-flash", name: "Gemini 3.8 Flash", note: "Fast and low cost." },
  { key: "deepseek", id: "deepseek/deepseek-v4.1-flash", name: "DeepSeek V4.1 Flash", note: "Very low cost." },
  { key: "nemotron", id: "nvidia/nemotron-3-ultra-550b-a55b:free", name: "Nemotron 3 Ultra (free)", note: "Free and shared, so it is sometimes slow or busy." },
];

export const MAX_MODEL = 80;
const MODEL_ID = /^[A-Za-z0-9][A-Za-z0-9._:/~+-]*$/;

/** A model id as it is kept: trimmed, and empty when it is not the shape of one (letters, digits and . _ : / ~ + -), so nothing odd is sent to a provider. */
export function cleanModel(v: unknown): string {
  const s = typeof v === "string" ? v.trim() : "";
  return s.length > 0 && s.length <= MAX_MODEL && MODEL_ID.test(s) ? s : "";
}

/** The suggested model with this id, if it is one. */
export const suggestedModel = (id: string): SuggestedModel | undefined => SUGGESTED_MODELS.find((m) => m.id.toLowerCase() === id.toLowerCase());

/** Models that cost nothing on OpenRouter end in ":free". */
export const isFreeModel = (id: string): boolean => id.toLowerCase().endsWith(":free");

/** Claude's larger models are for a person's own OpenRouter account only. */
export const needsOpenRouter = (id: string): boolean => /claude[-._]?(sonnet|opus)/i.test(id);

/**
 * The model a chat is sent to. On the person's own account it is the CoTrader's own choice, or else what the connection uses. On the shared connection (paid for by whoever runs
 * this server) only a free model may be chosen: any other choice falls back to the connection's own, so nobody can run an expensive model on someone else's key.
 */
export function modelFor(chosen: string, connection: string, own: boolean, openrouter = own): string {
  const m = cleanModel(chosen);
  if (!m) return connection;
  if (needsOpenRouter(m) && !openrouter) return connection;
  return own || isFreeModel(m) ? m : connection;
}
