import assert from "node:assert/strict";
import { test } from "node:test";
import { paperBuyHref, readBuyLink } from "../src/lib/paper/link.ts";

const MINT = "DezXAZ8z7PnrnRJjz3wXBoRgixCa6xjnB7YaB1pPB263";

test("a paper buy address carries the token, and reads back as the same token", () => {
  const href = paperBuyHref({ mint: MINT, symbol: "BONK", name: "Bonk & friends" });
  assert.match(href, /^\/paper\?buy=DezXAZ8z7P/);
  assert.deepEqual(readBuyLink(href.slice(href.indexOf("?"))), { mint: MINT, symbol: "BONK", name: "Bonk & friends" });
});

test("only a real token address is taken, and the name and ticker are made one short clean line", () => {
  for (const bad of ["", "?", "?buy=", "?buy=nope", "?buy=<script>", `?symbol=BONK`, `?buy=${MINT}x`.replace(MINT + "x", "11")]) assert.equal(readBuyLink(bad), null, bad);
  const long = readBuyLink(`?buy=${MINT}&symbol=${"A".repeat(80)}&name=${encodeURIComponent("Line one\nline\ttwo " + "z".repeat(200))}`)!;
  assert.equal(long.symbol.length, 24);
  assert.ok(long.name.length <= 60);
  assert.doesNotMatch(long.name, /[\n\t]/);
  // With no name, the ticker is it; with neither, the dialog still has the address to go on.
  assert.deepEqual(readBuyLink(`?buy=${MINT}&symbol=BONK`), { mint: MINT, symbol: "BONK", name: "BONK" });
  assert.deepEqual(readBuyLink(`?buy=${MINT}`), { mint: MINT, symbol: "", name: "" });
});
