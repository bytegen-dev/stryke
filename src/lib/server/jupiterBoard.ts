import { getBase58Decoder } from "@solana/kit";
import { solanaRpc } from "../chain/solanaRpc.ts";
import { JLP_POOL, JUPITER_PERPS_PROGRAM } from "../perps/jupiterLive.ts";
import { JUP_WINDOWS, parseSlice, POSITION_DISCRIMINATOR, rankJupiterTraders, SLICE, timeBuckets, WINDOW_SECONDS, type JupTrader, type JupWindow, type ReadPosition } from "../perps/jupiterTraders.ts";
import { getStores } from "./stores.ts";

const b58 = getBase58Decoder();
const KEY = "jup:leaderboard:3";
/** How long a read of the chain is used before the next one. */
const FRESH_MS = 30 * 60 * 1000;

export interface Board {
  /** The traders ranked over each window: positions that changed in the last day, week or month. */
  windows: Record<JupWindow, JupTrader[]>;
  updatedAt: number;
}

interface Raw {
  pubkey: string;
  account: { data: [string, string] };
}

/**
 * Reads the positions of the pool that changed in the last week and ranks their owners. One request per stretch of 65,536 seconds (about 18 hours), each matching the two
 * bytes of the update time that name it, so the node only returns positions that changed lately and never the pool's whole history.
 */
export async function readBoard(now = Math.floor(Date.now() / 1000)): Promise<Board | null> {
  const buckets = timeBuckets(now, WINDOW_SECONDS.month);
  const all: ReadPosition[] = [];
  let failed = 0;
  // A few at a time: a month is about forty stretches, and the node is not asked for them all at once.
  for (let i = 0; i < buckets.length; i += 5) {
    await Promise.all(
      buckets.slice(i, i + 5).map(async ({ bytes }) => {
        const res = await solanaRpc<Raw[]>(
          "mainnet",
          "getProgramAccounts",
          [
            JUPITER_PERPS_PROGRAM,
            { encoding: "base64", dataSlice: SLICE, filters: [{ memcmp: { offset: 0, bytes: b58.decode(POSITION_DISCRIMINATOR) } }, { memcmp: { offset: 40, bytes: JLP_POOL } }, { memcmp: { offset: 146, bytes: b58.decode(bytes) } }] },
          ],
          60_000,
        );
        if (!res) {
          failed++;
          return;
        }
        for (const a of res) {
          const p = parseSlice(Buffer.from(a.account.data[0], "base64"));
          if (p) all.push(p);
        }
      }),
    );
  }
  // A few missing stretches only thin out the oldest part of the month; too many and the read is not used.
  if (failed > buckets.length / 4) return null;
  const windows = Object.fromEntries(JUP_WINDOWS.map((w) => [w, rankJupiterTraders(all, { now, seconds: WINDOW_SECONDS[w] })])) as Record<JupWindow, JupTrader[]>;
  return { windows, updatedAt: now * 1000 };
}

let inFlight: Promise<Board | null> | null = null;

/** The leaderboard: the saved one while it is fresh, otherwise a new read (one at a time, however many ask). Falls back to the saved one when the chain can't be read. */
export async function getBoard(): Promise<Board | null> {
  const store = getStores().copy;
  let saved: Board | null = null;
  try {
    const raw = await store.getDemo(KEY);
    saved = raw ? (JSON.parse(raw) as Board) : null;
  } catch {
    saved = null;
  }
  if (saved && Date.now() - saved.updatedAt < FRESH_MS) return saved;
  inFlight ??= readBoard()
    .then(async (b) => {
      if (b) await store.putDemo(KEY, JSON.stringify(b));
      return b;
    })
    .finally(() => {
      inFlight = null;
    });
  return (await inFlight) ?? saved;
}
