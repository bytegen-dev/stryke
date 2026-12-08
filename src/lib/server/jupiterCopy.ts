import { getBase58Decoder } from "@solana/kit";
import { solanaRpc } from "../chain/solanaRpc.ts";
import { JLP_POOL, JUPITER_PERPS_PROGRAM } from "../perps/jupiterLive.ts";
import { copyLeverage, keyOf, parseSubs, planCopy, MIN_COPY_AMOUNT, type JupSub, type LeadPosition, type WatchEvent } from "../perps/jupiterCopy.ts";
import { parseSlice, POSITION_DISCRIMINATOR, SLICE } from "../perps/jupiterTraders.ts";
import type { PerpMarket } from "../perps/markets.ts";
import { closePosition, openPosition, type PaperPerpsAccount } from "../perps/paper.ts";
import { getStores } from "./stores.ts";

const b58 = getBase58Decoder();
/** A follow is looked at no more often than this (seconds), however often the account is read. */
const LOOK_EVERY = 8;

export const subsKey = (accountId: string) => `jup:subs:${accountId}`;

export async function loadSubs(accountId: string): Promise<JupSub[]> {
  try {
    const raw = await getStores().copy.getDemo(subsKey(accountId));
    return raw ? parseSubs(JSON.parse(raw)) : [];
  } catch {
    return [];
  }
}

export const saveSubs = (accountId: string, subs: JupSub[]) => getStores().copy.putDemo(subsKey(accountId), JSON.stringify(subs));

interface Raw {
  account: { data: [string, string] };
}

/** The positions a wallet holds on Jupiter's pool now, read from the chain; null when the chain can't be read. */
export async function readLeadPositions(owner: string): Promise<LeadPosition[] | null> {
  const res = await solanaRpc<Raw[]>(
    "mainnet",
    "getProgramAccounts",
    [JUPITER_PERPS_PROGRAM, { encoding: "base64", dataSlice: SLICE, filters: [{ memcmp: { offset: 0, bytes: b58.decode(POSITION_DISCRIMINATOR) } }, { memcmp: { offset: 8, bytes: owner } }, { memcmp: { offset: 40, bytes: JLP_POOL } }] }],
    8_000,
  );
  if (!res) return null;
  const out: LeadPosition[] = [];
  for (const a of res) {
    const p = parseSlice(Buffer.from(a.account.data[0], "base64"));
    if (p && p.sizeUsd > 0) out.push({ market: p.market, side: p.side, sizeUsd: p.sizeUsd, collateralUsd: p.collateralUsd });
  }
  return out;
}

/**
 * Brings the follower's demo account in line with the traders they copy: looks at each lead's positions and opens or closes the matching ones. It runs whenever the
 * account is read, so copies move while the person has the app open (and catch up when they return), with nothing running in between.
 */
export async function syncCopies(accountId: string, acc: PaperPerpsAccount, markets: Map<string, PerpMarket>, now: number): Promise<{ acc: PaperPerpsAccount; events: WatchEvent[] }> {
  const subs = await loadSubs(accountId);
  const events: WatchEvent[] = [];
  if (subs.length === 0) return { acc, events };
  const looks = await Promise.all(subs.map((s) => (now - s.checkedAt < LOOK_EVERY ? null : readLeadPositions(s.lead))));
  let changed = false;
  let next = acc;
  subs.forEach((sub, i) => {
    const lead = looks[i];
    if (!lead) return;
    const plan = planCopy(sub, lead);
    if (sub.mode === "watch") {
      for (const p of plan.opens) events.push({ key: `jupwatch:${sub.lead}:${keyOf(p)}:opened`, lead: sub.lead, action: "opened", market: p.market, side: p.side, sizeUsd: p.sizeUsd, at: now });
      for (const k of plan.closes) {
        const [market, side] = k.split(":") as [WatchEvent["market"], WatchEvent["side"]];
        events.push({ key: `jupwatch:${sub.lead}:${k}:closed`, lead: sub.lead, action: "closed", market, side, sizeUsd: 0, at: now });
      }
      sub.seen = lead.map(keyOf);
      sub.checkedAt = now;
      changed = true;
      return;
    }
    for (const k of plan.closes) {
      const id = sub.held[k];
      sub.held = Object.fromEntries(Object.entries(sub.held).filter(([key]) => key !== k));
      const p = id ? next.positions.find((x) => x.id === id) : undefined;
      if (p) {
        const r = closePosition(next, p.id, 1, markets.get(p.market), now);
        if (r.ok) next = r.value;
      }
    }
    for (const p of plan.opens) {
      const market = markets.get(p.market);
      const margin = Math.min(sub.amount, next.balance);
      if (!market || margin < MIN_COPY_AMOUNT) continue;
      const r = openPosition(next, { market: p.market, side: p.side, margin, leverage: copyLeverage(p, sub.maxLeverage, market.maxLeverage) }, market, now);
      if (r.ok) {
        next = r.value.account;
        sub.held[keyOf(p)] = r.value.position.id;
      }
    }
    sub.seen = lead.map(keyOf);
    sub.checkedAt = now;
    changed = true;
  });
  if (changed) await saveSubs(accountId, subs);
  return { acc: next, events };
}
