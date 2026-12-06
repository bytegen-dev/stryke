import test from "node:test";
import assert from "node:assert/strict";
import { parseGeckoLogos } from "../src/lib/tokens/geckoLogos.ts";

test("keeps real pictures by lower-case address and drops the placeholder", () => {
  const m = parseGeckoLogos({ data: [
    { attributes: { address: "0xABC", image_url: "https://assets.geckoterminal.com/a.png" } },
    { attributes: { address: "0xdef", image_url: "https://assets.geckoterminal.com/missing.png" } },
    { attributes: { address: "0x123", image_url: "http://x/a.png" } },
  ] });
  assert.deepEqual([...m], [["0xabc", "https://assets.geckoterminal.com/a.png"]]);
  assert.equal(parseGeckoLogos(null).size, 0);
});
