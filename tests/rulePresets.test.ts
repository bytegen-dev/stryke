import assert from "node:assert/strict";
import { test } from "node:test";
import { cleanSpot, exportPreset, freeName, importPreset, readCustom, SPOT_PRESETS } from "../src/lib/rules/presets.ts";

test("our presets are all valid rules", () => {
  for (const p of SPOT_PRESETS) assert.deepEqual(cleanSpot(p.rules), p.rules, p.name);
});

test("a preset survives being exported and imported", () => {
  const text = exportPreset("spot", "Mine", { stopAlertPct: 20, trims: [{ atGainPct: 80, sellPct: 40 }] });
  const back = importPreset("spot", text, cleanSpot);
  assert.deepEqual(back, { ok: true, name: "Mine", rules: { stopAlertPct: 20, trims: [{ atGainPct: 80, sellPct: 40 }] } });
});

test("an import keeps only valid rules", () => {
  const text = JSON.stringify({ app: "stryke-cotrader", type: "rule-preset", kind: "spot", name: "  Odd   one ", rules: { stopAlertPct: -4, giveBackPct: 30, evil: true } });
  assert.deepEqual(importPreset("spot", text, cleanSpot), { ok: true, name: "Odd one", rules: { giveBackPct: 30 } });
});

test("an import says what is wrong", () => {
  assert.equal(importPreset("spot", "nope", cleanSpot).ok, false);
  assert.equal(importPreset("spot", "{}", cleanSpot).ok, false);
  const perps = exportPreset("perps", "P", {});
  const r = importPreset("spot", perps, cleanSpot);
  assert.equal(r.ok, false);
});

test("a free name is found", () => {
  assert.equal(freeName("Mine", []), "Mine");
  assert.equal(freeName("Mine", ["mine", "Mine 2"]), "Mine 3");
  assert.equal(freeName("   ", []), "Preset");
});

test("kept presets that are not valid are dropped", () => {
  assert.deepEqual(readCustom("nope", cleanSpot), []);
  const kept = readCustom(JSON.stringify([{ id: "a", name: "A", rules: { stopAlertPct: 5 } }, { id: "", name: "B" }, { name: "C" }]), cleanSpot);
  assert.deepEqual(kept, [{ id: "a", name: "A", rules: { stopAlertPct: 5 } }]);
});
