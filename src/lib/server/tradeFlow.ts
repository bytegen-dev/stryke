import { addTrade, FLOW_WINDOW_MIN, prune, summarize, type FlowBuckets } from "../perps/flow.ts";
import { hlInfo } from "./livePerps.ts";

const WS_URL = "wss://api.hyperliquid.xyz/ws";
const IDLE_MS = FLOW_WINDOW_MIN * 60_000;

interface Feed {
  buckets: FlowBuckets;
  since: number;
  lastViewed: number;
}

interface State {
  feeds: Map<string, Feed>;
  ws: WebSocket | null;
  retry: ReturnType<typeof setTimeout> | null;
  sweep: ReturnType<typeof setInterval> | null;
}

// One connection and one set of counters per server process, kept across hot reloads.
const g = globalThis as unknown as { __tradeFlow?: State };
const state: State = (g.__tradeFlow ??= { feeds: new Map(), ws: null, retry: null, sweep: null });

function send(msg: object) {
  if (state.ws?.readyState === WebSocket.OPEN) state.ws.send(JSON.stringify(msg));
}

function connect() {
  if (state.ws || typeof WebSocket === "undefined") return;
  const ws = new WebSocket(WS_URL);
  state.ws = ws;
  ws.onopen = () => {
    for (const coin of state.feeds.keys()) send({ method: "subscribe", subscription: { type: "trades", coin } });
  };
  ws.onmessage = (e) => {
    try {
      const m = JSON.parse(String(e.data)) as { channel?: string; data?: { coin?: string; side?: string; px?: string; sz?: string; time?: number }[] };
      if (m.channel !== "trades" || !Array.isArray(m.data)) return;
      for (const t of m.data) {
        const feed = t.coin ? state.feeds.get(t.coin) : undefined;
        if (feed) addTrade(feed.buckets, t);
      }
    } catch {
      /* a message that isn't a trade */
    }
  };
  const lost = () => {
    if (state.ws !== ws) return;
    state.ws = null;
    // Counters keep what they have; a gap while reconnecting is simply not counted.
    if (state.feeds.size && !state.retry) state.retry = setTimeout(() => ((state.retry = null), connect()), 3000);
  };
  ws.onclose = lost;
  ws.onerror = lost;
}

function startSweep() {
  if (state.sweep) return;
  state.sweep = setInterval(() => {
    const now = Date.now();
    for (const [coin, feed] of state.feeds) {
      prune(feed.buckets, now);
      if (now - feed.lastViewed > IDLE_MS) {
        state.feeds.delete(coin);
        send({ method: "unsubscribe", subscription: { type: "trades", coin } });
      }
    }
    if (!state.feeds.size && state.ws) {
      state.ws.close();
      state.ws = null;
    }
  }, 60_000);
  state.sweep.unref?.();
}

/** Start (or keep) recording a market's trades, and say what has been recorded: the buy share over up to the last 30 minutes and how long that really covers. Null until a trade has been seen. */
export async function marketFlow(coin: string): Promise<{ buyShare: number; minutes: number } | null> {
  let feed = state.feeds.get(coin);
  if (!feed) {
    feed = { buckets: new Map(), since: Date.now(), lastViewed: Date.now() };
    state.feeds.set(coin, feed);
    connect();
    send({ method: "subscribe", subscription: { type: "trades", coin } });
    startSweep();
    // Start with the latest few trades so the first look isn't empty.
    const recent = await hlInfo<unknown>({ type: "recentTrades", coin }).catch(() => null);
    if (Array.isArray(recent)) for (const t of recent) addTrade(feed.buckets, t as never);
  }
  feed.lastViewed = Date.now();
  return summarize(feed.buckets, Date.now(), feed.since);
}
