import assert from "node:assert/strict";
import test from "node:test";
import { MAX_NAME } from "../src/lib/agent/profile.ts";
import { NAME_PARTS, randomDisplayName } from "../src/lib/accounts/randomName.ts";

test("a new display name is an adjective, a creature or thing, and a three-digit number", () => {
  for (let i = 0; i < 200; i++) {
    const [adj, noun, num, ...rest] = randomDisplayName().split(" ");
    assert.equal(rest.length, 0);
    assert.ok((NAME_PARTS.ADJECTIVES as readonly string[]).includes(adj), adj);
    assert.ok((NAME_PARTS.NOUNS as readonly string[]).includes(noun), noun);
    assert.match(num, /^[1-9]\d{2}$/);
  }
});

test("every possible name fits a display name, and names rarely repeat", () => {
  const longest = Math.max(...NAME_PARTS.ADJECTIVES.map((a) => a.length)) + Math.max(...NAME_PARTS.NOUNS.map((n) => n.length)) + 2 + 3;
  assert.ok(longest <= MAX_NAME, `${longest} > ${MAX_NAME}`);
  const seen = new Set(Array.from({ length: 500 }, randomDisplayName));
  assert.ok(seen.size > 490);
});
