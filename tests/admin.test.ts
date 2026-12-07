import assert from "node:assert/strict";
import { test } from "node:test";
import { ADMIN_COOKIE, ADMIN_MAX_AGE, ADMIN_PENDING_COOKIE, PENDING_MAX_AGE, adminConfigured, adminToken, checkAdminPassword, isAdmin, passwordDone, passwordToken } from "../src/lib/server/adminAuth.ts";
import { configValue, configValues, createMemorySettingsStore, removeSetting, saveSetting, settingsStore, settingStatuses } from "../src/lib/server/appSettings.ts";

const SECRET = "x".repeat(32);
const WALLET = "11111111111111111111111111111112";
const env = (extra: Record<string, string> = {}) => ({ ADMIN_PASSWORD: "correct horse battery", ADMIN_WALLET: WALLET, AGENT_KEY_SECRET: SECRET, ...extra });
const withCookie = (value: string) => new Request("https://example.test/api/admin/settings", { headers: { cookie: `${ADMIN_COOKIE}=${value}` } });

test("admin: needs a long enough password, and only that password gets in", () => {
  assert.equal(adminConfigured({}), false);
  assert.equal(adminConfigured({ ADMIN_PASSWORD: "short" }), false);
  assert.equal(adminConfigured(env()), true);
  assert.equal(adminConfigured(env({ ADMIN_WALLET: "" })), false);
  assert.equal(adminConfigured(env({ ADMIN_WALLET: "not an address" })), false);
  assert.equal(checkAdminPassword("correct horse battery", env()), true);
  assert.equal(checkAdminPassword("correct horse batter", env()), false);
  assert.equal(checkAdminPassword(undefined, env()), false);
  assert.equal(checkAdminPassword("anything", {}), false);
});

test("admin: a sign-in cookie is signed, expires, and stops working when the password changes", () => {
  const now = Date.now();
  const token = adminToken(now, env());
  assert.equal(isAdmin(withCookie(token), now + 1000, env()), true);
  assert.equal(isAdmin(withCookie(token), now + (ADMIN_MAX_AGE + 5) * 1000, env()), false);
  assert.equal(isAdmin(withCookie(token), now, env({ ADMIN_PASSWORD: "a different long password" })), false);
  assert.equal(isAdmin(withCookie(`${token.split(".")[0]}.${"0".repeat(64)}`), now, env()), false);
  assert.equal(isAdmin(withCookie("garbage"), now, env()), false);
  assert.equal(isAdmin(new Request("https://example.test/"), now, env()), false);
  assert.equal(isAdmin(withCookie(token), now, {}), false);
});

test("admin: the password alone is not a sign-in, and each cookie only does its own job", () => {
  const now = Date.now();
  const pw = passwordToken(now, env());
  const asAdmin = (v: string) => new Request("https://example.test/", { headers: { cookie: `${ADMIN_COOKIE}=${v}` } });
  const asPending = (v: string) => new Request("https://example.test/", { headers: { cookie: `${ADMIN_PENDING_COOKIE}=${v}` } });
  assert.equal(passwordDone(asPending(pw), now + 1000, env()), true);
  assert.equal(isAdmin(asPending(pw), now + 1000, env()), false);
  assert.equal(isAdmin(asAdmin(pw), now + 1000, env()), false); // a password cookie moved to the sign-in cookie does not work
  assert.equal(passwordDone(asPending(adminToken(now, env())), now + 1000, env()), false);
  assert.equal(passwordDone(asPending(pw), now + (PENDING_MAX_AGE + 5) * 1000, env()), false);
  assert.equal(passwordDone(asPending(pw), now, env({ ADMIN_WALLET: "11111111111111111111111111111113" })), false);
});

test("settings: saved sealed, win over the environment, and removing goes back to it", async () => {
  const g = globalThis as { __replaySettings?: unknown; __replaySettingsCache?: unknown };
  g.__replaySettings = createMemorySettingsStore();
  g.__replaySettingsCache = undefined;
  const e = env({ OPENROUTER_API_KEY: "env-key-1234567" });
  // Nothing saved: the environment answers (under either of its names).
  assert.equal(await configValue("AGENT_API_KEY", e), "env-key-1234567");
  assert.equal((await settingStatuses(e)).find((s) => s.name === "AGENT_API_KEY")?.source, "environment");
  // Saving wins, and what is stored is sealed (not the key).
  assert.equal(await saveSetting("AGENT_API_KEY", "  sk-or-admin-abcdefgh  ", e), null);
  assert.equal(await configValue("AGENT_API_KEY", { ...e }), "sk-or-admin-abcdefgh");
  const raw = await settingsStore().all();
  assert.ok(raw.AGENT_API_KEY.startsWith("v1.") && !raw.AGENT_API_KEY.includes("abcdefgh"));
  // The page is shown only the last four characters of a key, never the key.
  const shown = (await settingStatuses(e)).find((s) => s.name === "AGENT_API_KEY")!;
  assert.deepEqual([shown.source, shown.preview], ["admin", "••••efgh"]);
  assert.ok(!JSON.stringify(await settingStatuses(e)).includes("sk-or-admin"));
  // A model id is not secret, so it is shown as it is.
  assert.equal(await saveSetting("AGENT_MODEL", "nousresearch/hermes-4-405b", e), null);
  assert.equal((await settingStatuses(e)).find((s) => s.name === "AGENT_MODEL")?.preview, "nousresearch/hermes-4-405b");
  // Removing goes back to the environment.
  assert.equal(await removeSetting("AGENT_API_KEY"), true);
  assert.equal(await configValue("AGENT_API_KEY", e), "env-key-1234567");
  assert.equal(await removeSetting("AGENT_API_KEY"), false);
  assert.equal(await removeSetting("DATABASE_URL"), false);
});

test("settings: refuses what it should", async () => {
  const g = globalThis as { __replaySettings?: unknown; __replaySettingsCache?: unknown };
  g.__replaySettings = createMemorySettingsStore();
  g.__replaySettingsCache = undefined;
  assert.match((await saveSetting("AGENT_API_KEY", "key", { ADMIN_PASSWORD: "correct horse battery" })) ?? "", /AGENT_KEY_SECRET/);
  assert.match((await saveSetting("DATABASE_URL", "postgres://x", env())) ?? "", /doesn't exist/);
  assert.ok(await saveSetting("AGENT_API_KEY", "   ", env()));
  assert.ok(await saveSetting("AGENT_API_KEY", "has a space", env()));
  assert.ok(await saveSetting("AGENT_API_KEY", "k".repeat(600), env()));
  assert.ok(await saveSetting("AGENT_BASE_URL", "http://insecure.example/v1", env()));
  assert.ok(await saveSetting("AGENT_BASE_URL", "not a url", env()));
  assert.equal(await saveSetting("AGENT_BASE_URL", "https://api.example.com/v1", env()), null);
  // A value sealed with another secret is not read back (it is as if it were not set).
  g.__replaySettingsCache = undefined;
  assert.deepEqual(await configValues({ ...env(), AGENT_KEY_SECRET: "y".repeat(32) }, Date.now() + 99_000), {});
});

import { verifyTurnstile } from "../src/lib/server/turnstile.ts";

test("turnstile: only a pass Cloudflare confirms gets through", async () => {
  const answer = (body: unknown, ok = true) => (async () => new Response(JSON.stringify(body), { status: ok ? 200 : 500 })) as unknown as typeof fetch;
  const e = { TURNSTILE_SECRET_KEY: "secret" };
  assert.equal(await verifyTurnstile("token", "1.2.3.4", e, answer({ success: true })), true);
  assert.equal(await verifyTurnstile("token", null, e, answer({ success: false })), false);
  assert.equal(await verifyTurnstile("token", null, e, answer({ success: true }, false)), false);
  assert.equal(await verifyTurnstile("", null, e, answer({ success: true })), false);
  assert.equal(await verifyTurnstile(undefined, null, e, answer({ success: true })), false);
  assert.equal(await verifyTurnstile("token", null, {}, answer({ success: true })), false);
  assert.equal(await verifyTurnstile("token", null, e, (async () => { throw new Error("down"); }) as unknown as typeof fetch), false);
});
