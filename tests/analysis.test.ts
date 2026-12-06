import assert from "node:assert/strict";
import test from "node:test";
import { analyze, atr, ema, parseCandles, rsi, sma, type Candle } from "../src/lib/perps/analysis.ts";

const candles = (closes: number[], step = 3_600_000): Candle[] => closes.map((c, i) => ({ t: i * step, o: c, h: c * 1.01, l: c * 0.99, c, v: 100 }));

test("averages and RSI match hand-worked values", () => {
  assert.equal(sma([1, 2, 3, 4], 2), 3.5);
  assert.equal(sma([1], 2), null);
  assert.equal(ema([2, 2, 2, 2], 3), 2);
  assert.equal(rsi(Array.from({ length: 30 }, (_, i) => i + 1)), 100);
  assert.equal(rsi(Array.from({ length: 30 }, (_, i) => 30 - i)), 0);
  assert.equal(rsi(Array(30).fill(5)), 50);
  assert.equal(rsi([1, 2, 3]), null);
});

test("atr is the usual candle range", () => {
  const a = atr(candles(Array(30).fill(100)));
  assert.ok(a !== null && Math.abs(a - 2) < 1e-9);
});

test("a steady climb reads as an uptrend, overbought, near its high", () => {
  const r = analyze(candles(Array.from({ length: 200 }, (_, i) => 100 + i)), "1h")!;
  assert.equal(r.trend, "up");
  assert.equal(r.rsi_reading, "overbought");
  assert.equal(r.change_24h_percent, Number((((299 - 275) / 275) * 100).toFixed(2)));
  assert.ok((r.below_range_high_percent as number) < 1.5);
});

test("a fall reads as a downtrend, and too few candles say nothing", () => {
  assert.equal(analyze(candles(Array.from({ length: 200 }, (_, i) => 300 - i)), "1h")!.trend, "down");
  assert.equal(analyze(candles([1, 2, 3]), "1h"), null);
});

test("candles from Hyperliquid are read as numbers, sorted, and bad rows dropped", () => {
  const out = parseCandles([{ t: 2, o: "1", h: "2", l: "1", c: "2", v: "5" }, { t: 1, o: "1", h: "2", l: "1", c: "1.5", v: "5" }, { t: 3, o: "x" }]);
  assert.deepEqual(out.map((c) => c.t), [1, 2]);
  assert.deepEqual(parseCandles({}), []);
});

import { parseHeadlines, newsConfigured } from "../src/lib/news/cryptopanic.ts";
import { ageWords, runTool } from "../src/lib/agent/tools.ts";

test("headlines are cut to plain short fields and bad rows are dropped", () => {
  const rows = parseHeadlines({ results: [{ title: "  BTC   up\nnow ", published_at: "2026-12-06T10:00:00Z", source: { title: "Wire" }, votes: { important: 3, positive: 2, negative: "x" } }, { title: "", published_at: "2026-12-06T10:00:00Z" }, { title: "No date" }] });
  assert.equal(rows.length, 1);
  assert.deepEqual({ ...rows[0], at: 0 }, { title: "BTC up now", source: "Wire", at: 0, important: 3, positive: 2, negative: 0 });
  assert.deepEqual(parseHeadlines(null), []);
  assert.equal(newsConfigured({}), false);
  assert.equal(newsConfigured({ CRYPTOPANIC_API_KEY: "k" }), true);
});

test("the news tool says it is unverified, and says plainly when there is no source", async () => {
  const base = { watches: [], alerts: [], names: async () => ({}) };
  assert.match(JSON.parse(await runTool("get_news", {}, base)).error, /isn't available/);
  const got = JSON.parse(await runTool("get_news", { coin: "BTC" }, { ...base, news: async () => [{ title: "Hello", source: "Wire", at: Date.now() / 1000 - 600, important: 1, positive: 0, negative: 0 }] }));
  assert.match(got.note, /Unverified/);
  assert.equal(got.headlines[0].age, "10 minutes");
  assert.deepEqual([0, 30, 60, 69 * 60, 120 * 60, 26 * 3600, 49 * 3600].map(ageWords), ["under a minute", "under a minute", "1 minute", "1 hour 9 minutes", "2 hours", "1 day 2 hours", "2 days 1 hour"].map((x, i) => (i === 1 ? "1 minute" : x)));
});

import { fetchRssHeadlines, mentions, parseFeed } from "../src/lib/news/rss.ts";

const FEED = (items: string) => `<rss><channel>${items}</channel></rss>`;
const item = (t: string, d: string) => `<item><title><![CDATA[${t}]]></title><pubDate>${d}</pubDate></item>`;

test("an RSS feed is read into plain headlines, newest first, with entities decoded", () => {
  const rows = parseFeed(FEED(item("Old &amp; quiet", "Sat, 05 Dec 2026 10:00:00 +0000") + item("Bitcoin <b>jumps</b>", "Sun, 06 Dec 2026 10:00:00 +0000") + "<item><title>No date</title></item>"), "Wire");
  assert.deepEqual(rows.map((r) => r.title), ["Bitcoin jumps", "Old & quiet"]);
  assert.equal(rows[0].source, "Wire");
});

test("a coin is matched by name or by its ticker as a whole word", () => {
  assert.ok(mentions("Bitcoin holds 100k", "BTC"));
  assert.ok(mentions("SOL breaks out", "sol"));
  assert.ok(!mentions("Console makers rally", "SOL"));
  assert.ok(mentions("anything", ""));
});

test("headlines are merged from the feeds that answer, and one that fails is skipped", async () => {
  const fetcher = (async (url: string) => (String(url).includes("decrypt") ? new Response(FEED(item("Solana ETF filed", "Sun, 06 Dec 2026 11:00:00 +0000") + item("Other news", "Sun, 06 Dec 2026 12:00:00 +0000"))) : new Response("no", { status: 500 }))) as unknown as typeof fetch;
  const all = await fetchRssHeadlines(null, 8, fetcher);
  assert.equal(all.length, 2);
  assert.deepEqual((await fetchRssHeadlines("SOL", 8, fetcher)).map((h) => h.title), ["Solana ETF filed"]);
  await assert.rejects(fetchRssHeadlines(null, 8, (async () => new Response("no", { status: 500 })) as unknown as typeof fetch));
});

import { fetchNews, newsQuery, parseGoogleNews } from "../src/lib/news/rss.ts";

test("Google News titles split into headline and publisher, and the search names the coin and the days", () => {
  const rows = parseGoogleNews(FEED(item("Solana ETF filed - Nasdaq", "Sun, 06 Dec 2026 11:00:00 +0000") + item("Short", "Sun, 06 Dec 2026 10:00:00 +0000")));
  assert.deepEqual(rows.map((r) => [r.title, r.source]), [["Solana ETF filed", "Nasdaq"], ["Short", "Google News"]]);
  assert.match(newsQuery("SOL"), /solana OR SOL.*when:3d/);
  assert.match(newsQuery("bitcoin quantum threat"), /\(bitcoin quantum threat\) crypto/);
  assert.match(newsQuery(null), /when:1d/);
});

test("Google News and the feeds are merged newest first without repeats, and either one failing is fine", async () => {
  const fetcher = (async (url: string) => {
    const u = String(url);
    if (u.includes("news.google.com")) return new Response(FEED(item("Solana ETF filed - Nasdaq", "Sun, 06 Dec 2026 12:00:00 +0000") + item("Solana staking grows - Wire", "Sun, 06 Dec 2026 09:00:00 +0000")));
    if (u.includes("decrypt")) return new Response(FEED(item("Solana ETF filed", "Sun, 06 Dec 2026 11:00:00 +0000")));
    return new Response("no", { status: 500 });
  }) as unknown as typeof fetch;
  const rows = await fetchNews("SOL", 8, fetcher);
  assert.deepEqual(rows.map((r) => r.title), ["Solana ETF filed", "Solana staking grows"]);
  await assert.rejects(fetchNews("SOL", 8, (async () => new Response("no", { status: 500 })) as unknown as typeof fetch));
});
