import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { test } from "node:test";
import { LOCALES, englishName, isLocale, localeFromHeader, localeOfRequest } from "../src/i18n/locales.ts";
import { systemPrompt, DEFAULT_PROFILE } from "../src/lib/agent/profile.ts";
import { SUGGESTED_MODELS } from "../src/lib/agent/models.ts";

type Tree = { [k: string]: string | Tree };
const load = (code: string): Tree => JSON.parse(readFileSync(new URL(`../messages/${code}.json`, import.meta.url), "utf8"));
const flat = (t: Tree, prefix = ""): Record<string, string> => Object.assign({}, ...Object.entries(t).map(([k, v]) => (typeof v === "string" ? { [`${prefix}${k}`]: v } : flat(v, `${prefix}${k}.`))));
// The names a text is given: `{name}`, and `{count, plural, …}` too, since a language with no plural forms writes that one as plain `{count}`. Each name counts once.
const placeholders = (s: string) => [...new Set([...s.matchAll(/\{(\w+)\s*[,}]/g)].map((m) => m[1]))].sort().join(",");

test("every language has exactly the texts English has, with the same placeholders", () => {
  const en = flat(load("en"));
  for (const { code } of LOCALES) {
    const other = flat(load(code));
    assert.deepEqual(Object.keys(other).sort(), Object.keys(en).sort(), `${code} keys differ from en`);
    for (const [k, v] of Object.entries(other)) {
      assert.ok(v.trim().length > 0, `${code}.${k} is empty`);
      assert.equal(placeholders(v), placeholders(en[k]), `${code}.${k} placeholders differ`);
    }
  }
});

test("the language comes from the browser's list, English when none is offered", () => {
  assert.equal(localeFromHeader("de-DE,de;q=0.9,en;q=0.8"), "de");
  assert.equal(localeFromHeader("pt-BR,zh-CN;q=0.8"), "zh");
  assert.equal(localeFromHeader("pt-BR"), "en");
  assert.equal(localeFromHeader(null), "en");
  assert.ok(isLocale("ko") && !isLocale("xx"));
});

test("a request's language is the chosen one, else the browser's, else English", () => {
  assert.equal(localeOfRequest("a=1; stryke-locale=ja; b=2", "de"), "ja");
  assert.equal(localeOfRequest("stryke-locale=xx", "de-DE,de;q=0.9"), "de");
  assert.equal(localeOfRequest(null, null), "en");
  assert.equal(englishName("ko"), "Korean");
  for (const l of LOCALES) assert.ok(l.english.length > 0);
});

test("the CoTrader is told to answer in the chosen language, and left alone in English", () => {
  assert.match(systemPrompt(DEFAULT_PROFILE, "", "Japanese"), /uses the app in Japanese\. Answer in Japanese/);
  assert.doesNotMatch(systemPrompt(DEFAULT_PROFILE, "", "English"), /uses the app in/);
  assert.doesNotMatch(systemPrompt(DEFAULT_PROFILE), /uses the app in/);
});

test("every suggested model has its note in every language", () => {
  for (const { code } of LOCALES) {
    const model = load(code).model as Tree;
    for (const m of SUGGESTED_MODELS) assert.ok(typeof model[m.key] === "string", `${code}.model.${m.key} is missing`);
  }
  assert.equal((load("en").model as Tree)[SUGGESTED_MODELS[0].key], SUGGESTED_MODELS[0].note);
});
