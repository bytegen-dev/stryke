import assert from "node:assert/strict";
import { test } from "node:test";
import { cleanImageUrl, isSafeImageType } from "../src/lib/server/imageProxy.ts";

test("only a plain public https address is fetched for a picture", () => {
  assert.equal(cleanImageUrl("https://cdn.example.com/a.png?x=1")?.hostname, "cdn.example.com");
  for (const bad of ["http://cdn.example.com/a.png", "https://localhost/a.png", "https://127.0.0.1/a.png", "https://[::1]/a.png", "https://user:pw@cdn.example.com/a.png", "https://intranet/a.png", "https://x.internal/a.png", "ftp://cdn.example.com/a", "javascript:alert(1)", "", 5, null]) assert.equal(cleanImageUrl(bad), null, String(bad));
  assert.equal(cleanImageUrl("https://cdn.example.com/" + "a".repeat(1100)), null);
});

test("pictures are passed on, but not SVG (it can carry script) or anything else", () => {
  for (const ok of ["image/png", "image/jpeg", "image/webp", "image/gif", "image/png; charset=x"]) assert.equal(isSafeImageType(ok), true, ok);
  for (const bad of ["image/svg+xml", "text/html", "application/json", "video/mp4", "", null]) assert.equal(isSafeImageType(bad), false, String(bad));
});
