import assert from "node:assert/strict";
import { test } from "node:test";
import { isMarketName } from "../src/lib/server/perpIcon.ts";

test("only a perps market name is fetched as an icon, never a path or another host", () => {
  for (const ok of ["BTC", "TRUMP", "kPEPE", "xyz:TSLA", "flx:GOLD", "1000BONK"]) assert.equal(isMarketName(ok), true, ok);
  for (const bad of ["", "../x", "BTC/../../a", "BTC.svg", "a b", "x:y:z", ":BTC", "https://evil.example", "%2e%2e", "A".repeat(30), null, 5]) assert.equal(isMarketName(bad), false, String(bad));
});
