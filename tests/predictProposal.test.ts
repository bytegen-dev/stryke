import assert from "node:assert/strict";
import { test } from "node:test";
import { cleanPredictProposal, describePredictProposal, readPredictProposal } from "../src/lib/agent/predictProposal.ts";
import { readProposals } from "../src/lib/agent/paperTrade.ts";
import { runTool } from "../src/lib/agent/tools.ts";
import { SAMPLE_MARKETS, stateOf } from "../src/lib/predict/markets.ts";

const now = Math.floor(Date.now() / 1000);
const open = SAMPLE_MARKETS.find((m) => stateOf(m, now) === "open")!;
const closed = { ...open, id: "closed-one", end: now - 10 };

test("a prediction suggestion is cleaned against the markets as they are", () => {
  const ok = cleanPredictProposal({ market: open.id, side: "yes", amount: 50.456 }, SAMPLE_MARKETS, now);
  assert.ok(ok.ok);
  if (ok.ok) assert.deepEqual([ok.proposal.kind, ok.proposal.side, ok.proposal.amount], ["predict", "yes", 50.46]);
  assert.equal(cleanPredictProposal({ market: "nope", side: "yes", amount: 5 }, SAMPLE_MARKETS, now).ok, false);
  assert.equal(cleanPredictProposal({ market: open.id, side: "maybe", amount: 5 }, SAMPLE_MARKETS, now).ok, false);
  assert.equal(cleanPredictProposal({ market: open.id, side: "no", amount: -1 }, SAMPLE_MARKETS, now).ok, false);
  assert.equal(cleanPredictProposal({ market: open.id, side: "no", amount: 1_000_000 }, SAMPLE_MARKETS, now).ok, false);
  assert.equal(cleanPredictProposal({ market: "closed-one", side: "no", amount: 5 }, [closed], now).ok, false);
});

test("a saved prediction suggestion is read back, and junk is left out", () => {
  const p = { kind: "predict", market: open.id, question: "Q?", side: "no", amount: 20 };
  assert.deepEqual(readPredictProposal(p), p);
  assert.equal(readPredictProposal({ ...p, side: "x" }), null);
  assert.equal(readPredictProposal({ ...p, amount: 0 }), null);
  assert.deepEqual(readProposals([p, { kind: "predict" }]), [p]);
  assert.equal(describePredictProposal({ kind: "predict", market: open.id, question: "Q?", side: "no", amount: 20 }), "Buy $20 of NO");
});

test("the tools list the markets and suggest a trade", async () => {
  const proposed: unknown[] = [];
  const ctx = { watches: [], alerts: [], predictMarkets: async () => SAMPLE_MARKETS, propose: (p: unknown) => (proposed.push(p), true) } as never;
  const list = JSON.parse(await runTool("get_predict_markets", {}, ctx)) as { id: string; chance_of_yes_percent: number }[];
  assert.ok(list.length > 0 && list.every((m) => m.chance_of_yes_percent >= 0 && m.chance_of_yes_percent <= 100));
  const r = JSON.parse(await runTool("propose_predict_trade", { market: open.id, side: "yes", amount: 25 }, ctx)) as { suggested?: boolean };
  assert.equal(r.suggested, true);
  assert.equal(proposed.length, 1);
  const bad = JSON.parse(await runTool("propose_predict_trade", { market: "nope", side: "yes", amount: 25 }, ctx)) as { error?: string };
  assert.ok(bad.error);
});
