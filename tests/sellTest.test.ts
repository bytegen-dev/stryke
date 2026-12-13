import { test } from "node:test";
import assert from "node:assert/strict";
import { testSell, type SellDeps } from "../src/lib/safety/sellTest.ts";
import { assessRug, rugCheck } from "../src/lib/safety/rugcheck.ts";
import { checklist, withRug, withSellTest } from "../src/lib/safety/safety.ts";

/** A coin with a pool and two ordinary holders, whose test sales end as `runs` says, in turn. */
function deps(runs: unknown[], lamports = 1_000_000_000): SellDeps {
  const owners = ["pool", "ann", "ben"];
  return {
    rpc: async <T>(method: string, params: unknown[]) => {
      if (method === "getTokenLargestAccounts") return { value: owners.map((o) => ({ address: `acct-${o}`, amount: "1000" })) } as T;
      if (method === "simulateTransaction") return { value: { err: runs.shift() } } as T;
      const asked = params[0] as string[];
      if (asked[0].startsWith("acct-")) return { value: asked.map((a) => ({ data: { parsed: { info: { owner: a.slice(5) } } } })) } as T;
      return { value: asked.map((a) => ({ owner: a === "pool" ? "SomeProgram" : "11111111111111111111111111111111", lamports })) } as T;
    },
    fetch: (async (url: string) => new Response(JSON.stringify(url.includes("/quote") ? { outAmount: "5" } : { swapTransaction: "tx" }))) as typeof fetch,
  };
}

test("one sale that runs is enough to say it could be sold", async () => {
  assert.equal(await testSell("mint", deps([{ InstructionError: 1 }, null])), "sold");
});

test("two sales that do not run and none that does is a failure, one alone says nothing", async () => {
  assert.equal(await testSell("mint", deps(["no", "no"])), "failed");
  assert.equal(await testSell("mint", deps(["no"], 0)), null);
});

test("a failed test sale is a caution with a crossed line, and a passed one a ticked line", () => {
  const clean = { level: "none" as const, reasons: [] };
  const bad = withSellTest(clean, "failed");
  assert.equal(bad.level, "caution");
  assert.deepEqual(checklist(bad, "solana")[0], { check: "sale", found: [{ code: "sellFailed" }] });
  assert.deepEqual(checklist(withSellTest(clean, "sold"), "solana")[0], { check: "sale", found: [] });
  assert.equal(checklist(withSellTest(clean, null), "solana")[0].check, "freeze");
});

test("RugCheck fails a coin only for a risk it calls a danger, and says nothing when it cannot be read", async () => {
  assert.equal(assessRug({ risks: [{ level: "warn" }] }), "good");
  assert.equal(assessRug({ risks: [{ level: "danger" }] }), "risky");
  assert.equal(await rugCheck("mint", (async () => new Response("no", { status: 500 })) as typeof fetch), null);
  const bad = withRug({ level: "none", reasons: [] }, "risky");
  assert.equal(bad.level, "caution");
  assert.deepEqual(checklist(bad, "solana").at(-1), { check: "rug", found: [{ code: "rugRisk" }] });
});
