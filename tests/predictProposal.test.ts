import assert from "node:assert/strict";
import { test } from "node:test";
import { cleanLivePredictProposal, cleanPredictProposal, describePredictProposal, readPredictProposal } from "../src/lib/agent/predictProposal.ts";
import { readProposals } from "../src/lib/agent/paperTrade.ts";
import { runTool } from "../src/lib/agent/tools.ts";
import { stateOf, type PredictMarket } from "../src/lib/predict/markets.ts";

const question = (id: string, chance: number): PredictMarket => ({ id, question: `Question ${id}?`, subject: "Polymarket", category: "crypto", chance, start: 0, end: 4_000_000_000, volume: 1_000, traders: 0, rules: "" });
const SAMPLE_MARKETS = [question("10000000001", 0.4), question("10000000002", 0.7)];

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

const liveEvent = { id: "e1", title: "Fed in December?", category: "economics", provider: "polymarket", image: null, close: now + 1000, volume: 1000, marketCount: 1, markets: [{ id: "POLY-1", title: "No change", yes: 0.9, no: 0.1, volume: 10 }] };

test("a live suggestion is cleaned against the live markets, the smallest order and the cap", () => {
  const ok = cleanLivePredictProposal({ market: "POLY-1", side: "no", amount: "$25" }, [liveEvent], 100);
  assert.ok(ok.ok);
  if (ok.ok) assert.deepEqual([ok.proposal.live, ok.proposal.side, ok.proposal.amount, ok.proposal.question], [true, "no", 25, "Fed in December?: No change"]);
  assert.equal(cleanLivePredictProposal({ market: "nope", side: "yes", amount: 10 }, [liveEvent], 100).ok, false);
  assert.equal(cleanLivePredictProposal({ market: "POLY-1", side: "yes", amount: 4 }, [liveEvent], 100).ok, false);
  assert.equal(cleanLivePredictProposal({ market: "POLY-1", side: "yes", amount: 101 }, [liveEvent], 100).ok, false);
  assert.equal(cleanLivePredictProposal({ market: "POLY-1", side: "up", amount: 10 }, [liveEvent], 100).ok, false);
});

test("a saved live suggestion keeps its flag and says it is real USDC", () => {
  const p = { kind: "predict", market: "POLY-1", question: "Q?", side: "yes", amount: 10, live: true };
  assert.deepEqual(readPredictProposal(p), p);
  assert.match(describePredictProposal(p as never), /real USDC/);
});
