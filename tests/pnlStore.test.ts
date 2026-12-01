import assert from "node:assert/strict";
import { test } from "node:test";
import { cleanName, createMemoryPnlStore, MAX_BACKGROUNDS } from "../src/lib/pnl/store.ts";

const file = (name: string, n = 3) => ({ name, mime: "image/png", bytes: new Uint8Array(n).fill(7) });

test("a background is kept for its account, the last used comes first, and nobody else can read it", async () => {
  const s = createMemoryPnlStore();
  const a = await s.add("acc1", file("one.png"));
  const b = await s.add("acc1", file("two.png"));
  assert.deepEqual((await s.list("acc1")).map((m) => m.name), ["two.png", "one.png"]); // the newest one is the default
  assert.equal(await s.use("acc1", a.id), true);
  assert.deepEqual((await s.list("acc1")).map((m) => m.name), ["one.png", "two.png"]); // choosing one makes it the default
  assert.equal((await s.get("acc1", b.id))?.bytes.byteLength, 3);
  assert.equal(await s.get("acc2", b.id), null);
  assert.equal(await s.use("acc2", b.id), false);
  assert.equal(await s.remove("acc2", b.id), false);
  assert.deepEqual(await s.list("acc2"), []);
  assert.equal(await s.remove("acc1", b.id), true);
  assert.equal((await s.list("acc1")).length, 1);
});

test("an account keeps its most recently used few, and a file name is made safe to keep", async () => {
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
