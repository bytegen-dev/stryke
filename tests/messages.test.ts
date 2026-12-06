import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { test } from "node:test";
import { LOCALES, isLocale, localeFromHeader } from "../src/i18n/locales.ts";

type Tree = { [k: string]: string | Tree };
const load = (code: string): Tree => JSON.parse(readFileSync(new URL(`../messages/${code}.json`, import.meta.url), "utf8"));
const flat = (t: Tree, prefix = ""): Record<string, string> => Object.assign({}, ...Object.entries(t).map(([k, v]) => (typeof v === "string" ? { [`${prefix}${k}`]: v } : flat(v, `${prefix}${k}.`))));
const placeholders = (s: string) => [...s.matchAll(/\{(\w+)\}/g)].map((m) => m[1]).sort().join(",");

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
