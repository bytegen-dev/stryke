import { open, seal, secretFromEnv } from "../agent/secret.ts";
import { ensureSchema } from "../db/schema.ts";
import { localQuery } from "../db/local.ts";
import { neonQuery, type Query } from "../db/query.ts";

/**
 * Keys and settings the whole app uses, which the person who runs it can add or change on the admin page without a new deploy. A value set there wins over the same name in
 * the environment; removing it goes back to the environment. Values are kept sealed (AES-256-GCM, with AGENT_KEY_SECRET), so a copy of the database shows nothing.
 */

export interface SettingSpec {
  name: string;
  label: string;
  /** A key or token: never shown again once saved, only its last four characters. */
  secret: boolean;
  help: string;
  /** Other names the environment may use for it. */
  alsoEnv?: string[];
  placeholder?: string;
}

/** What may be set. (Only what is read through `configValue`; the rest stays in the environment.) */
export const SETTINGS: SettingSpec[] = [
  { name: "AGENT_API_KEY", label: "Chat model key", secret: true, alsoEnv: ["OPENROUTER_API_KEY"], help: "The key behind the shared free chat. An OpenRouter key works for any model there, including free ones." },
  { name: "AGENT_MODEL", label: "Chat model", secret: false, help: "The model id the shared chat uses, for example nvidia/nemotron-3-ultra-550b-a55b:free. Empty uses the built-in default.", placeholder: "nvidia/nemotron-3-ultra-550b-a55b:free" },
  { name: "AGENT_BASE_URL", label: "Chat provider address", secret: false, help: "Where the shared chat sends requests, for providers other than OpenRouter. Empty uses OpenRouter.", placeholder: "https://openrouter.ai/api/v1" },
];
export const SETTING_NAMES = SETTINGS.map((s) => s.name);
/** The longest value kept. */
export const MAX_VALUE = 500;

export interface SettingsStore {
  /** The sealed values by name. */
  all(): Promise<Record<string, string>>;
  set(name: string, sealed: string): Promise<void>;
  remove(name: string): Promise<boolean>;
}

export function createMemorySettingsStore(): SettingsStore {
  const rows = new Map<string, string>();
  return {
    async all() {
      return Object.fromEntries(rows);
    },
    async set(name, sealed) {
      rows.set(name, sealed);
    },
    async remove(name) {
      return rows.delete(name);
    },
  };
}

export function createSqlSettingsStore(query: Query): SettingsStore {
  return {
    async all() {
      await ensureSchema(query);
      return Object.fromEntries((await query("SELECT name, value_enc FROM app_settings")).map((r) => [String(r.name), String(r.value_enc)]));
    },
    async set(name, sealed) {
      await ensureSchema(query);
      await query("INSERT INTO app_settings (name, value_enc) VALUES ($1, $2) ON CONFLICT (name) DO UPDATE SET value_enc = EXCLUDED.value_enc, updated_at = now()", [name, sealed]);
    },
    async remove(name) {
      await ensureSchema(query);
      return (await query("DELETE FROM app_settings WHERE name = $1 RETURNING name", [name])).length > 0;
    },
  };
}

const g = globalThis as { __replaySettings?: SettingsStore; __replaySettingsCache?: { at: number; values: Record<string, string> } };
export function settingsStore(): SettingsStore {
  if (g.__replaySettings) return g.__replaySettings;
  const query = neonQuery() ?? localQuery();
  return (g.__replaySettings = query ? createSqlSettingsStore(query) : createMemorySettingsStore());
}

/** How long a value read from the database is trusted before it is read again (each server instance keeps its own copy). */
const FRESH_MS = 20_000;

/** The stored values, unsealed. Empty when nothing is stored or there is no AGENT_KEY_SECRET to unseal with. */
async function stored(store: SettingsStore, env: Record<string, string | undefined>, now: number): Promise<Record<string, string>> {
  const secret = secretFromEnv(env);
  if (!secret) return {};
  const out: Record<string, string> = {};
  for (const [name, sealed] of Object.entries(await store.all())) {
    const plain = open(sealed, secret);
    if (plain !== null && SETTING_NAMES.includes(name)) out[name] = plain;
  }
  void now;
  return out;
}

/** The values the app uses: what was set on the admin page, else the environment. Kept for a few seconds so a busy server does not ask the database for each request. */
export async function configValues(env: Record<string, string | undefined> = process.env, now: number = Date.now()): Promise<Record<string, string>> {
  if (env === process.env && g.__replaySettingsCache && now - g.__replaySettingsCache.at < FRESH_MS) return g.__replaySettingsCache.values;
  let values: Record<string, string> = {};
  try {
    values = await stored(settingsStore(), env, now);
  } catch {
    /* the database could not be read: the environment alone is used, so the app keeps working */
  }
  if (env === process.env) g.__replaySettingsCache = { at: now, values };
  return values;
}

/** One value: set on the admin page, else the environment (trimmed), else empty. */
export async function configValue(name: string, env: Record<string, string | undefined> = process.env): Promise<string> {
  const spec = SETTINGS.find((s) => s.name === name);
  const set = (await configValues(env))[name];
  if (set) return set;
  for (const n of [name, ...(spec?.alsoEnv ?? [])]) if ((env[n] ?? "").trim()) return env[n]!.trim();
  return "";
}

/** The environment with the admin page's values laid over it, for code that reads an environment (the chat provider). */
export async function configEnv(env: Record<string, string | undefined> = process.env): Promise<Record<string, string | undefined>> {
  return { ...env, ...(await configValues(env)) };
}

export function forgetConfigCache(): void {
  g.__replaySettingsCache = undefined;
}

export interface SettingStatus {
  name: string;
  label: string;
  help: string;
  secret: boolean;
  placeholder?: string;
  /** Where the value in use comes from. */
  source: "admin" | "environment" | "none";
  /** What to show: the value itself, or for a secret only its last four characters. Empty when none. */
  preview: string;
}

const last4 = (v: string) => (v.length > 8 ? `••••${v.slice(-4)}` : "••••");

/** What the admin page shows for each setting. */
export async function settingStatuses(env: Record<string, string | undefined> = process.env): Promise<SettingStatus[]> {
  const set = await stored(settingsStore(), env, Date.now());
  return SETTINGS.map((s) => {
    const fromAdmin = set[s.name];
    const fromEnv = [s.name, ...(s.alsoEnv ?? [])].map((n) => (env[n] ?? "").trim()).find(Boolean) ?? "";
    const value = fromAdmin || fromEnv;
    return { name: s.name, label: s.label, help: s.help, secret: s.secret, ...(s.placeholder ? { placeholder: s.placeholder } : {}), source: fromAdmin ? "admin" : fromEnv ? "environment" : "none", preview: value ? (s.secret ? last4(value) : value) : "" };
  });
}

/** Saves a value from the admin page. Returns an error in words, or null when saved. */
export async function saveSetting(name: string, value: unknown, env: Record<string, string | undefined> = process.env): Promise<string | null> {
  const spec = SETTINGS.find((s) => s.name === name);
  if (!spec) return "That setting doesn't exist.";
  const secret = secretFromEnv(env);
  if (!secret) return "Set AGENT_KEY_SECRET (24 or more characters) in the environment first. It is what keeps saved keys sealed.";
  if (typeof value !== "string") return "Send the value as text.";
  const v = value.trim();
  if (!v) return "Type a value, or remove the setting to go back to the environment.";
  if (v.length > MAX_VALUE || /[\u0000-\u001f\u007f\s]/.test(v)) return "That value has spaces, line breaks or is too long.";
  if (name === "AGENT_BASE_URL") {
    try {
      if (new URL(v).protocol !== "https:") return "The provider address must start with https://.";
    } catch {
      return "That isn't a web address.";
    }
  }
  await settingsStore().set(name, seal(v, secret));
  forgetConfigCache();
  return null;
}

export async function removeSetting(name: string): Promise<boolean> {
  if (!SETTING_NAMES.includes(name)) return false;
  const gone = await settingsStore().remove(name);
  forgetConfigCache();
  return gone;
}
