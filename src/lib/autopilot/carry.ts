import type { PerpMarket } from "../perps/markets.ts";
import { TAKER_FEE } from "../perps/paper.ts";
import type { AutopilotState, CarryLeg } from "./types.ts";

/** The fee assumed on the spot side of a hedged position, as a fraction of its value. The perp side pays the market's own fee. */
export const SPOT_FEE = 0.001;

const feeRate = (m: PerpMarket) => (m.takerFee ?? TAKER_FEE) + SPOT_FEE;

/**
 * Opens a hedged position: `capital` dollars of the coin held and the same short on the perp. The cash taken is twice that (the perp at 1x needs as much margin as its value)
 * plus the fees on both sides. The coin's price cancels between the two sides, so it earns only the funding that longs pay shorts, which can turn negative.
 */
export function openCarry(state: AutopilotState, market: PerpMarket, capital: number, now: number): AutopilotState {
  const fee = capital * feeRate(market);
  const leg: CarryLeg = { id: `c${state.seq + 1}`, market: market.name, symbol: market.symbol, capital, openedAt: now, fundingAt: now, funding: 0, fees: fee };
  return { ...state, seq: state.seq + 1, account: { ...state.account, balance: state.account.balance - 2 * capital - fee }, carry: [...state.carry, leg] };
}

/** Counts the funding earned (or paid) since each hedged position was last counted, at the market's current hourly rate: the short side receives it when it is positive. */
export function accrueCarry(legs: CarryLeg[], markets: Map<string, PerpMarket>, now: number): CarryLeg[] {
  return legs.map((l) => {
    const m = markets.get(l.market);
    if (!m) return l;
    const hours = Math.max(0, now - l.fundingAt) / 3600;
    return hours > 0 ? { ...l, funding: l.funding + l.capital * m.fundingHourly * hours, fundingAt: now } : l;
  });
}

/** What a hedged position is worth in cash now: both sides, plus the funding it has earned. */
export const carryValue = (l: CarryLeg): number => 2 * l.capital + l.funding;

/** What closing it would leave after the fee to close, less what it cost to open: the result so far. */
export const carryResult = (l: CarryLeg, m?: PerpMarket): number => l.funding - l.fees - l.capital * (m ? feeRate(m) : TAKER_FEE + SPOT_FEE);

/** Closes a hedged position: both sides come back with the funding, less the fee to close. Returns what it made after every fee, for the screen. */
export function closeCarry(state: AutopilotState, id: string, market: PerpMarket | undefined): { state: AutopilotState; result: number; leg: CarryLeg } | null {
  const leg = state.carry.find((l) => l.id === id);
  if (!leg) return null;
  const fee = leg.capital * (market ? feeRate(market) : TAKER_FEE + SPOT_FEE);
  const back = carryValue(leg) - fee;
  return { state: { ...state, account: { ...state.account, balance: state.account.balance + back }, carry: state.carry.filter((l) => l.id !== id) }, result: leg.funding - leg.fees - fee, leg };
}
