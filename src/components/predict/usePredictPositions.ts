"use client";

import { useCallback, useEffect, useState } from "react";

/** What someone holds in one market: shares of one side, and what they paid for them. */
export interface PredictPosition {
  marketId: string;
  side: "yes" | "no";
  shares: number;
  cost: number;
  openedAt: number;
}

const KEY = "stryke:predict-positions";
const EVENT = "stryke:predict-positions-changed";

function read(): PredictPosition[] {
  try {
    const raw = JSON.parse(localStorage.getItem(KEY) ?? "[]");
    return Array.isArray(raw) ? raw.filter((p) => p && typeof p.marketId === "string" && typeof p.shares === "number" && typeof p.cost === "number") : [];
  } catch {
    return [];
  }
}

/** The positions kept in this browser while the markets run on sample data. `ready` is false until they have been read, so a screen can show its skeleton first. */
export function usePredictPositions() {
  const [positions, setPositions] = useState<PredictPosition[]>([]);
  const [ready, setReady] = useState(false);
  useEffect(() => {
    const load = () => {
      setPositions(read());
      setReady(true);
    };
    load();
    window.addEventListener(EVENT, load);
    window.addEventListener("storage", load);
    return () => {
      window.removeEventListener(EVENT, load);
      window.removeEventListener("storage", load);
    };
  }, []);
  /** Adds a buy to the position in that market and side, or opens it. */
  const add = useCallback((buy: Omit<PredictPosition, "openedAt">) => {
    const all = read();
    const i = all.findIndex((p) => p.marketId === buy.marketId && p.side === buy.side);
    if (i >= 0) all[i] = { ...all[i], shares: all[i].shares + buy.shares, cost: all[i].cost + buy.cost };
    else all.push({ ...buy, openedAt: Math.floor(Date.now() / 1000) });
    localStorage.setItem(KEY, JSON.stringify(all));
    window.dispatchEvent(new Event(EVENT));
  }, []);
  /** Sells part or all of a position back for `proceeds`. */
  const sell = useCallback((marketId: string, side: "yes" | "no", shares: number) => {
    const all = read();
    const i = all.findIndex((p) => p.marketId === marketId && p.side === side);
    if (i < 0) return;
    const left = all[i].shares - shares;
    if (left <= 1e-9) all.splice(i, 1);
    else all[i] = { ...all[i], cost: all[i].cost * (left / all[i].shares), shares: left };
    localStorage.setItem(KEY, JSON.stringify(all));
    window.dispatchEvent(new Event(EVENT));
  }, []);
  return { positions, ready, add, sell };
}
