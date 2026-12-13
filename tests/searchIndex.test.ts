import assert from "node:assert/strict";
import { test } from "node:test";
import { ENTRIES, searchEntries } from "../src/lib/searchIndex.ts";

const titles = (q: string) => searchEntries(q, ENTRIES).map((e) => e.title);

test("with nothing typed every entry is returned, in its own order", () => {
  assert.equal(searchEntries("", ENTRIES).length, ENTRIES.length);
  assert.equal(searchEntries("   ", ENTRIES)[0].title, "Overview");
});

test("a screen is found by its name, the start of a word in it, or a word someone might use", () => {
  assert.equal(titles("alerts")[0], "Alerts");
  assert.equal(titles("score")[0], "Call scorecard");
  assert.ok(titles("dark mode").includes("Theme"));
  assert.ok(titles("naira").includes("Currency"));
  assert.ok(titles("log out").includes("Sign out"));
});

test("settings, rules, connections and docs are all in the index", () => {
  assert.ok(titles("hide").includes("Hide balances"));
  assert.ok(titles("trim").includes("Trim plan"));
  assert.ok(titles("merrymen").includes("Merrymen"));
  assert.ok(titles("webhook").includes("Webhooks"));
  assert.ok(titles("safe").includes("Is this safe?"));
  assert.ok(titles("scam").includes("Is this safe?"));
});

test("every word typed has to be found, so a stray word narrows the results instead of widening them", () => {
  assert.ok(titles("add wallet").includes("Add a wallet"));
  assert.deepEqual(titles("add zzzz"), []);
  assert.deepEqual(titles("qwertyuiop"), []);
});

test("a title that starts with the words comes before one that only mentions them", () => {
  const r = titles("alert");
  assert.ok(r.indexOf("Alerts") < r.indexOf("Turn on notifications") || !r.includes("Turn on notifications"));
  assert.equal(r[0], "Alerts");
});

test("every entry goes somewhere: an address, a docs page or an action", () => {
  for (const e of ENTRIES) assert.ok(e.href || e.action, `${e.id} has no destination`);
  for (const e of ENTRIES.filter((x) => x.external)) assert.match(e.href!, /^https:\/\/stryke\.markets\/docs/);
  assert.equal(new Set(ENTRIES.map((e) => e.id)).size, ENTRIES.length);
});

test("links: the landing address is a clean http(s) address, else the default", async () => {
  const { landingUrlFrom, DEFAULT_LANDING_URL } = await import("../src/lib/links.ts");
  assert.equal(DEFAULT_LANDING_URL, "https://stryke.markets");
  assert.equal(landingUrlFrom(undefined), DEFAULT_LANDING_URL);
  assert.equal(landingUrlFrom(""), DEFAULT_LANDING_URL);
  assert.equal(landingUrlFrom("  https://stryke.example.com/  "), "https://stryke.example.com");
  assert.equal(landingUrlFrom("http://localhost:3100"), "http://localhost:3100");
  assert.equal(landingUrlFrom("stryke.markets"), DEFAULT_LANDING_URL);
  assert.equal(landingUrlFrom("javascript:alert(1)"), DEFAULT_LANDING_URL);
  assert.equal(landingUrlFrom("https://a.b c"), DEFAULT_LANDING_URL);
});
