import assert from "node:assert/strict";
import { test } from "node:test";
import { paperTokenHref, readTrade } from "../src/lib/paper/link.ts";

const MINT = "DezXAZ8z7PnrnRJjz3wXBoRgixCa6xjnB7YaB1pPB263";

test("a token's paper page is under /paper/token, and may ask for a dialog", () => {
  assert.equal(paperTokenHref(MINT), `/paper/token/${MINT}`);
  assert.equal(paperTokenHref(MINT, "buy"), `/paper/token/${MINT}?trade=buy`);
});

test("only the two sides can be asked for", () => {
  assert.equal(readTrade("?trade=buy"), "buy");
  assert.equal(readTrade("?trade=sell"), "sell");
  for (const bad of ["", "?", "?trade=", "?trade=hold", "?trade=<script>", "?buy=buy"]) assert.equal(readTrade(bad), null, bad);
});
