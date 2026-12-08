import type { LivePosition } from "./live.ts";

/** A prediction position is judged by what it is worth against what was paid. */
export const LOSS_PCT = 30;
export const GAIN_PCT = 50;

export interface PredictAlert {
  key: string;
  kind: "stop" | "trim";
  severity: "info" | "warn" | "alert";
  /** Which wording to use, with the percent it moved. */
  what: "loss" | "gain" | "claim";
  pct: number;
  name: string;
}

/** What the open positions say that has not been said before: down a lot, up a lot, or settled in the person's favour. `fired` is what was already said. */
export function evaluatePredict(positions: LivePosition[], fired: string[]): { alerts: PredictAlert[]; fired: string[] } {
  const seen = new Set(fired);
  const alerts: PredictAlert[] = [];
  for (const p of positions) {
    const cost = p.value - p.pnl;
    const pct = cost > 0 ? (p.pnl / cost) * 100 : 0;
    const add = (what: PredictAlert["what"], kind: PredictAlert["kind"], severity: PredictAlert["severity"]) => {
      const key = `${p.id}:${what}`;
      if (seen.has(key)) return;
      seen.add(key);
      alerts.push({ key, kind, severity, what, pct: Math.abs(Math.round(pct)), name: p.title });
    };
    if (p.claimable) add("claim", "trim", "info");
    else if (pct <= -LOSS_PCT) add("loss", "stop", "alert");
    else if (pct >= GAIN_PCT) add("gain", "trim", "warn");
  }
  return { alerts, fired: [...seen].slice(-100) };
}
