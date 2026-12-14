import type { AutopilotEvent } from "./types.ts";

const eventKey = (e: AutopilotEvent) => `${e.at}:${e.code}:${JSON.stringify(e.data)}`;

/** What happened since `before` was read, oldest first. Passing up a trade is left out: it comes every few minutes and says nothing happened. */
export function newEvents(before: AutopilotEvent[], after: AutopilotEvent[]): AutopilotEvent[] {
  const seen = new Set(before.map(eventKey));
  return after.filter((e) => e.code !== "waited" && !seen.has(eventKey(e))).reverse();
}

/** An event's numbers as its sentence wants them: money written as money, and a side as a word. */
export function eventValues(e: AutopilotEvent, side: (side: "long" | "short") => string): Record<string, string | number> {
  const values: Record<string, string | number> = { ...e.data };
  if (e.data.side === "long" || e.data.side === "short") values.side = side(e.data.side);
  for (const k of ["margin", "capital", "pnl", "result", "gain"]) if (k in e.data) values[k] = `$${(Number(e.data[k]) || 0).toLocaleString("en-US", { maximumFractionDigits: 2 })}`;
  return values;
}
