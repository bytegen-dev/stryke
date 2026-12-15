import { Bot, FlaskConical, BellRing, TrendingUp, Wallet } from "lucide-react";
import type { IconComponent } from "@/components/kit/kit";
import type { WatchData } from "@/components/useWatchData";

/** What a person has so far, as far as the questions offered to them are concerned. */
export interface Activity {
  /** Wallets watched. */
  wallets: number;
  /** Positions held across them. */
  positions: number;
  /** Alerts raised, read or not. */
  alerts: number;
  /** Whether any watched wallet holds any coin or stablecoin. */
  funded: boolean;
}

export interface Ask {
  text: string;
  Icon: IconComponent;
}

/** What the watched wallets amount to, or null while they have not been read. */
export function activityOf(data: WatchData | null): Activity | null {
  if (!data) return null;
  return {
    wallets: data.watches.length,
    positions: data.watches.reduce((n, w) => n + w.view.length, 0),
    alerts: data.alerts.length,
    funded: data.watches.some((w) => (w.nativeBalance ?? 0) > 0 || (w.stableBalance ?? 0) > 0),
  };
}

/**
 * The questions offered under the box. Someone with nothing yet (no coins, no positions, no alerts) is not offered a summary of nothing: they are offered what the CoTrader
 * can do, what the market is doing, and the practice account. Someone who has something is offered questions about what they have, and only those that have an answer.
 * Nothing is offered until their wallets have been read.
 */
export function askPrompts(tc: (key: string) => string, activity: Activity | null): Ask[] {
  if (!activity) return [];
  if (activity.positions === 0 && activity.alerts === 0 && !activity.funded) {
    return [
      { text: tc("askWhat"), Icon: Bot },
      { text: tc("askMarket"), Icon: TrendingUp },
      { text: tc("askDemo"), Icon: FlaskConical },
    ];
  }
  const asks: Ask[] = [];
  if (activity.wallets > 0) asks.push({ text: tc("ask1"), Icon: Wallet });
  if (activity.positions > 0) asks.push({ text: tc("ask2"), Icon: TrendingUp });
  if (activity.alerts > 0) asks.push({ text: tc("ask3"), Icon: BellRing });
  if (asks.length < 3) asks.push({ text: tc("askMarket"), Icon: TrendingUp });
  return asks;
}
