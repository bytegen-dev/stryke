import assert from "node:assert/strict";
import { test } from "node:test";
import { logoSources } from "../src/lib/tokens/logo.ts";

test("a direct logo comes before a brief's logo and its other places", () => {
  assert.deepEqual(logoSources("https://a/1.png", { logo: "https://b/2.png", altLogos: ["https://c/3.png"] }), [
    "https://a/1.png",
    "https://b/2.png",
    "https://c/3.png",
  ]);
});

test("empty, non-https and repeated sources are skipped", () => {
  assert.deepEqual(logoSources(null, undefined, "http://x/1.png", "https://a/1.png", [{ logo: "https://a/1.png" }, undefined]), ["https://a/1.png"]);
});

test("nothing known gives nothing", () => {
  assert.deepEqual(logoSources([]), []);
});
