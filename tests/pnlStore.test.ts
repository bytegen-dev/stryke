import assert from "node:assert/strict";
import { test } from "node:test";
import { cleanName, createMemoryPnlStore, MAX_BACKGROUNDS } from "../src/lib/pnl/store.ts";

const file = (name: string, n = 3) => ({ name, mime: "image/png", bytes: new Uint8Array(n).fill(7) });

test("a background is kept for its account, a new one replaces it, and nobody else can read it", async () => {
  const s = createMemoryPnlStore();
  const a = await s.add("acc1", file("one.png"));
  const b = await s.add("acc1", file("two.png"));
  assert.deepEqual((await s.list("acc1")).map((m) => m.name), ["two.png"]); // an account keeps one: the new one took the place of the first
  assert.equal(await s.get("acc1", a.id), null);
  assert.equal(await s.use("acc1", b.id), true);
  assert.equal((await s.get("acc1", b.id))?.bytes.byteLength, 3);
  assert.equal(await s.get("acc2", b.id), null);
  assert.equal(await s.use("acc2", b.id), false);
  assert.equal(await s.remove("acc2", b.id), false);
  assert.deepEqual(await s.list("acc2"), []);
  assert.equal(await s.remove("acc1", b.id), true);
  assert.equal((await s.list("acc1")).length, 0);
});

test("an account keeps only the newest background, and a file name is made safe to keep", async () => {
  const s = createMemoryPnlStore();
  for (let i = 0; i < MAX_BACKGROUNDS + 2; i++) await s.add("acc1", file(`bg${i}.png`));
  const names = (await s.list("acc1")).map((m) => m.name);
  assert.equal(names.length, MAX_BACKGROUNDS);
  assert.equal(names[0], `bg${MAX_BACKGROUNDS + 1}.png`);
  assert.equal(names.includes("bg0.png"), false);
  assert.doesNotMatch(cleanName("../../etc/passwd\n"), /[/\\\n]/); // a name is only shown, never used as a path, but it carries no slash or line break
  assert.equal(cleanName(""), "Background");
  assert.equal(cleanName(7), "Background");
  assert.equal(cleanName("a".repeat(200)).length, 80);
});
