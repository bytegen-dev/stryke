import { liveEvents } from "./jupiterPredict.ts";
import { categoryOf, polymarketById } from "./polymarket.ts";
import type { LiveEvent } from "../predict/live.ts";
import { POLY_ID_BASE, type PredictMarket } from "../predict/markets.ts";

/** The most questions read one by one in a request: what an account can hold. */
export const MAX_HELD = 20;

/**
 * An Up or Down round as one question, or null when the event is not one. Jupiter lists it as two markets under one Polymarket number, "-0" for Up and "-1" for Down.
 */
function roundOf(e: LiveEvent, now: number): PredictMarket | null {
  const markets = e.all ?? e.markets;
  const up = markets.find((m) => /^POLY-\d+-0$/.test(m.id) && m.title === "Up");
  if (!up || markets.length > 2 || e.close <= now + 60) return null;
  const down = markets.find((m) => m.id === up.id.replace(/-0$/, "-1"));
  const chance = Math.min(0.999, Math.max(0.001, up.yes || 1 - (down?.yes ?? 0.5)));
  return {
    id: String(POLY_ID_BASE + BigInt(up.id.slice(5, -2))),
    question: e.title,
    subject: "Polymarket",
    category: "crypto",
    upDown: true,
    chance,
    ask: up.yes,
    bid: down?.yes ? 1 - down.yes : undefined,
    start: now - 86_400,
    end: e.close,
    volume: Math.round(e.volume),
    traders: 0,
    rules: "",
    image: e.image ?? undefined,
    source: { name: "Polymarket", url: "https://polymarket.com", chance },
  };
}

/**
 * The demo's list: the same events Live shows, from Jupiter, under the demo's number for each question. Only those with a Polymarket number (Polymarket prices and
 * decides them), so a market from another source is left out.
 */
export function fromLiveEvents(events: LiveEvent[], now: number): PredictMarket[] {
  return events.flatMap((e) => {
    const round = roundOf(e, now);
    if (round) return [round];
    return (e.all ?? e.markets).flatMap((m) => {
      const number = /^POLY-(\d+)$/.exec(m.id)?.[1];
      if (!number || e.close <= now + 3_600) return [];
      const category = e.category === "crypto" || e.category === "sports" || e.category === "politics" ? e.category : categoryOf(e.title);
      const chance = Math.min(0.999, Math.max(0.001, m.yes));
      return [{
        id: String(POLY_ID_BASE + BigInt(number)),
        question: e.marketCount > 1 ? `${e.title}: ${m.title}` : e.title,
        subject: "Polymarket",
        category,
        chance,
        ask: m.yes,
        bid: 1 - m.no,
        start: now - 86_400,
        end: e.close,
        volume: Math.round(m.volume),
        traders: 0,
        rules: "",
        image: e.image ?? undefined,
        ...(e.marketCount > 1 ? { group: { id: e.id, title: e.title, option: m.title } } : {}),
        source: { name: "Polymarket", url: "https://polymarket.com", chance },
      }];
    });
  });
}

/** The listed questions, with those asked for by number (one being viewed or held, which may be ended or decided) read from Polymarket itself. */
export async function predictState(asked: string[] = []): Promise<{ markets: PredictMarket[] }> {
  const now = Math.floor(Date.now() / 1000);
  const listed = fromLiveEvents((await liveEvents(now)) ?? [], now);
  const read = (await Promise.all([...new Set(asked)].slice(0, MAX_HELD).map((id) => polymarketById(id).catch(() => null)))).flatMap((x) => (x ? [x.market] : []));
  const byId = new Map(read.map((m) => [m.id, m]));
  // Polymarket's own reading replaces the listed one, keeping the event it is shown under.
  const markets = listed.map((m) => {
    const own = byId.get(m.id);
    byId.delete(m.id);
    return own ? { ...own, group: m.group } : m;
  });
  return { markets: [...markets, ...byId.values()] };
}
