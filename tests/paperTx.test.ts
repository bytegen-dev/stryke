import assert from "node:assert/strict";
import { test } from "node:test";
import { address, appendTransactionMessageInstructions, compileTransaction, createTransactionMessage, getBase64EncodedWireTransaction, pipe, setTransactionMessageFeePayer, setTransactionMessageLifetimeUsingBlockhash, type Instruction } from "@solana/kit";
import { PAPER_PROGRAM_ID } from "../src/lib/paper/program.ts";
import { PM_AMM } from "../src/lib/predict/program.ts";
import { isPaperTransaction } from "../src/lib/server/paperTx.ts";

const PAYER = address("11111111111111111111111111111112");
const SYSTEM = "11111111111111111111111111111111";
const ED25519 = "Ed25519SigVerify111111111111111111111111111";
const TOKEN = "TokenkegQfeZyiNwAJbNbGKPFXCWuBvf9Ss623VQ5DA";
const ATA = "ATokenGPvbdGVxr1b2hvZbsiqW5xWH25efTNsLJA8knL";

const tx = (programs: string[]) =>
  getBase64EncodedWireTransaction(
    compileTransaction(
      pipe(
        createTransactionMessage({ version: 0 }),
        (m) => setTransactionMessageFeePayer(PAYER, m),
        (m) => setTransactionMessageLifetimeUsingBlockhash({ blockhash: "EETubP5AKHgjPAhzPAFcb8BAY1hMH639CWCFTqi3hq1k" as never, lastValidBlockHeight: 1n }, m),
        (m) => appendTransactionMessageInstructions(programs.map((p): Instruction => ({ programAddress: address(p), data: new Uint8Array([1]) })), m),
      ),
    ),
  );

test("the devnet route passes on paper trading transactions: the paper program, and the ed25519 check before it", () => {
  assert.equal(isPaperTransaction(tx([PAPER_PROGRAM_ID])), true);
  assert.equal(isPaperTransaction(tx([ED25519, PAPER_PROGRAM_ID])), true);
});

test("it passes on nothing else: a transfer, a token program call, or a paper call with anything else added", () => {
  assert.equal(isPaperTransaction(tx([SYSTEM])), false);
  assert.equal(isPaperTransaction(tx([TOKEN])), false);
  assert.equal(isPaperTransaction(tx([PAPER_PROGRAM_ID, SYSTEM])), false);
  assert.equal(isPaperTransaction(tx([ED25519, PAPER_PROGRAM_ID, TOKEN])), false);
  assert.equal(isPaperTransaction(tx([PAPER_PROGRAM_ID, PAPER_PROGRAM_ID, PAPER_PROGRAM_ID, PAPER_PROGRAM_ID])), false);
});

test("it passes on nothing that is not a transaction", () => {
  for (const junk of ["", "AAAA", "not base64!!", Buffer.alloc(2000, 1).toString("base64")]) assert.equal(isPaperTransaction(junk), false, junk.slice(0, 8));
});

test("it passes on a Predict trade: the pm-AMM program, with the token accounts and tokens it needs, and nothing else", () => {
  assert.equal(isPaperTransaction(tx([PM_AMM])), true);
  assert.equal(isPaperTransaction(tx([ATA, ATA, ATA, PM_AMM, PM_AMM])), true);
  assert.equal(isPaperTransaction(tx([PM_AMM, TOKEN])), true);
  assert.equal(isPaperTransaction(tx([ATA, TOKEN])), false);
  assert.equal(isPaperTransaction(tx([PM_AMM, SYSTEM])), false);
  assert.equal(isPaperTransaction(tx([PM_AMM, PAPER_PROGRAM_ID])), false);
  assert.equal(isPaperTransaction(tx([ATA, ATA, ATA, ATA, PM_AMM, PM_AMM, PM_AMM])), false);
});

test("a memo may follow a trade, one at most, and never travels alone", () => {
  const MEMO = "MemoSq4gqABAXKb96qnH8TysNcWxMyWCqXgDLGmfcHr";
  assert.equal(isPaperTransaction(tx([ED25519, PAPER_PROGRAM_ID, MEMO])), true);
  assert.equal(isPaperTransaction(tx([PAPER_PROGRAM_ID, ED25519, PAPER_PROGRAM_ID, MEMO])), true);
  assert.equal(isPaperTransaction(tx([ATA, ATA, PM_AMM, PM_AMM, MEMO])), true);
  assert.equal(isPaperTransaction(tx([MEMO])), false);
  assert.equal(isPaperTransaction(tx([ED25519, MEMO])), false);
  assert.equal(isPaperTransaction(tx([PAPER_PROGRAM_ID, MEMO, MEMO])), false);
  assert.equal(isPaperTransaction(tx([SYSTEM, MEMO])), false);
});
