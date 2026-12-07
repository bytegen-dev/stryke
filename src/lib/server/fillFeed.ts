import { freshFillsOf, leadsToListenTo } from "../perps/fillFeed.ts";

const WS_URL = "wss://api.hyperliquid.xyz/ws";
const SYNC_MS = 10_000;
const PING_MS = 30_000;

interface Feed {
  ws: WebSocket | null;
  listening: Set<string>;
  retry: ReturnType<typeof setTimeout> | null;
  attempts: number;
  timers: ReturnType<typeof setInterval>[];
}

// One connection per server process, kept across hot reloads.
const g = globalThis as unknown as { __fillFeed?: Feed };

/**
 * Listens to the fills of the traders people copy and calls `onFill(lead)` the moment one is reported, so a copy starts within a fraction of a second instead of
 * at the next regular check. `followed()` says who is being copied now (re-read every ten seconds). It listens to at most ten traders (Hyperliquid's limit per IP):
 * the most followed; the regular checks still cover everyone, and cover a lost connection. Needs a server that stays running.
 */
export function startFillFeed(opts: { followed: () => Promise<string[]>; onFill: (lead: string) => void }): void {
  if (g.__fillFeed || typeof WebSocket === "undefined") return;
  const feed: Feed = (g.__fillFeed = { ws: null, listening: new Set(), retry: null, attempts: 0, timers: [] });

  const send = (msg: object) => {
    if (feed.ws?.readyState === WebSocket.OPEN) feed.ws.send(JSON.stringify(msg));
  };
  const subscription = (user: string) => ({ type: "userFills", user, aggregateByTime: true });

  const sync = async () => {
    let want: string[];
    try {
      want = leadsToListenTo(await opts.followed());
    } catch {
      return; // the next sync tries again
    }
    for (const lead of want) {
      if (!feed.listening.has(lead)) {
        feed.listening.add(lead);
        send({ method: "subscribe", subscription: subscription(lead) });
      }
    }
    for (const lead of [...feed.listening]) {
      if (!want.includes(lead)) {
        feed.listening.delete(lead);
        send({ method: "unsubscribe", subscription: subscription(lead) });
      }
    }
  };

  const connect = () => {
    const ws = new WebSocket(WS_URL);
    feed.ws = ws;
    ws.onopen = () => {
      feed.attempts = 0;
      for (const lead of feed.listening) send({ method: "subscribe", subscription: subscription(lead) });
      void sync();
    };
    ws.onmessage = (e) => {
      try {
        const lead = freshFillsOf(JSON.parse(String(e.data)));
        if (lead) opts.onFill(lead);
      } catch {
        /* a message that is not a fill */
      }
    };
    const lost = () => {
      if (feed.ws !== ws) return;
      feed.ws = null;
      // Reconnect with a growing pause (to 30 seconds); the regular checks cover the gap.
      feed.attempts++;
      feed.retry ??= setTimeout(() => ((feed.retry = null), connect()), Math.min(30_000, 1000 * 2 ** Math.min(feed.attempts, 5)));
    };
    ws.onclose = lost;
    ws.onerror = lost;
  };

  connect();
  feed.timers.push(setInterval(() => void sync(), SYNC_MS), setInterval(() => send({ method: "ping" }), PING_MS));
  for (const t of feed.timers) t.unref?.();
}
