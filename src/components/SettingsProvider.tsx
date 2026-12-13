"use client";

import { createContext, useCallback, useContext, useEffect, useMemo, useState } from "react";
import type { Unit } from "@/lib/cotrader/rules.ts";
import { showFigure, showMoney, type Figure, type Rates } from "@/lib/displayMoney.ts";
import { applySettings, DEFAULT_SETTINGS, parseSettings, STORAGE_KEY, type Settings } from "@/lib/settings.ts";

interface Ctx {
  settings: Settings;
  set: (patch: Partial<Settings>) => void;
  reset: () => void;
  /** The dollar price of each chain's own coin and the exchange rates, once known. */
  rates: Rates | null;
}

/** The last rates, kept in this browser so amounts are in the chosen currency from the first paint of a reload, and not in the wallet's coin until the rates arrive. They are refreshed right after. */
const RATES_KEY = "replay-cotrader-rates";

const SettingsContext = createContext<Ctx>({ settings: DEFAULT_SETTINGS, set: () => {}, reset: () => {}, rates: null });
export const useSettings = () => useContext(SettingsContext);

/** One amount, in the unit it is counted in, as a big figure and a small line under it, the way the viewer chose. */
export function useFigure(): (amount: number, unit: Unit) => Figure {
  const { settings, rates } = useSettings();
  return useCallback((amount: number, unit: Unit) => showFigure(amount, { unit, currency: settings.currency, second: settings.second, rates, hide: settings.hideBalances }), [settings.currency, settings.second, settings.hideBalances, rates]);
}

/** The dollar price of one of the chain's own coins (SOL, ETH, BNB), once known. Dollars need no price. */
export function useNativeUsd(): (unit: Unit) => number | null {
  const { rates } = useSettings();
  return useCallback((unit: Unit) => (unit === "USD" ? 1 : (rates?.native[unit] ?? null)), [rates]);
}

/** Shows an amount, in the unit it is counted in, the way the viewer chose: their currency, or dots when balances are hidden. */
export function useMoney(): (amount: number, unit: Unit, compact?: boolean) => string {
  const { settings, rates } = useSettings();
  return useCallback((amount: number, unit: Unit, compact?: boolean) => showMoney(amount, { unit, currency: settings.currency, rates, hide: settings.hideBalances, compact }), [settings.currency, settings.hideBalances, rates]);
}

/**
 * Holds the viewer's settings, saves them in this browser and keeps <html>'s attributes in step. The head script has already set those attributes before the first
 * paint; this makes them editable and follows the device's light or dark setting while "System" is chosen. While a fiat currency is chosen it also keeps the
 * exchange rates fresh.
 */
export function SettingsProvider({ children }: { children: React.ReactNode }) {
  const [settings, setSettings] = useState<Settings>(DEFAULT_SETTINGS);
  const [rates, setRates] = useState<Rates | null>(null);
  // False until the saved settings have been read: applying the defaults first would flip a saved "light" to the device's dark for a moment on every load.
  const [loaded, setLoaded] = useState(false);

  useEffect(() => {
    const id = setTimeout(() => {
      try {
        setSettings(parseSettings(localStorage.getItem(STORAGE_KEY)));
      } catch {
        /* storage blocked: keep the defaults */
      }
      setLoaded(true);
    }, 0);
    return () => clearTimeout(id);
  }, []);

  // The rates from the last visit, if they are less than a day old.
  useEffect(() => {
    const id = setTimeout(() => {
      try {
        const saved = JSON.parse(localStorage.getItem(RATES_KEY) ?? "null") as { at?: number; rates?: Rates } | null;
        if (saved?.rates && typeof saved.at === "number" && Date.now() - saved.at < 86_400_000 && Object.keys(saved.rates.native ?? {}).length > 0) setRates((prev) => prev ?? saved.rates!);
      } catch {
        /* nothing saved, or unreadable: they are fetched */
      }
    }, 0);
    return () => clearTimeout(id);
  }, []);

  // Another tab changed the settings.
  useEffect(() => {
    const onStorage = (e: StorageEvent) => {
      if (e.key === STORAGE_KEY) setSettings(parseSettings(e.newValue));
    };
    window.addEventListener("storage", onStorage);
    return () => window.removeEventListener("storage", onStorage);
  }, []);

  // Keep the page's attributes right, including when the device switches between light and dark while "System" is chosen.
  useEffect(() => {
    if (!loaded) return;
    const mq = window.matchMedia("(prefers-color-scheme: light)");
    const apply = () => applySettings(settings, mq.matches, document.documentElement);
    apply();
    mq.addEventListener("change", apply);
    return () => mq.removeEventListener("change", apply);
  }, [settings, loaded]);

  // The rates are always needed: a wallet's stablecoins are turned into the chain's own coin with that coin's price, and any currency or small line uses the rates. Fetched while the page is in view.
  const ready = loaded;
  useEffect(() => {
    if (!ready) return;
    let alive = true;
    const load = async () => {
      try {
        const j = (await (await fetch("/api/rates")).json()) as { native?: Rates["native"]; perUsd?: Record<string, number> };
        if (alive && j.native && Object.keys(j.native).length > 0) {
          const next = { native: j.native, perUsd: j.perUsd ?? {} };
          setRates(next);
          try {
            localStorage.setItem(RATES_KEY, JSON.stringify({ at: Date.now(), rates: next }));
          } catch {
            /* not saved: the next load fetches again */
          }
        }
      } catch {
        /* amounts stay in the wallet's own coin until the rates arrive */
      }
    };
    void load();
    const timer = setInterval(() => document.visibilityState === "visible" && void load(), 60_000);
    return () => {
      alive = false;
      clearInterval(timer);
    };
  }, [ready]);

  const set = useCallback((patch: Partial<Settings>) => {
    setSettings((prev) => {
      const next = { ...prev, ...patch };
      try {
        localStorage.setItem(STORAGE_KEY, JSON.stringify(next));
      } catch {
        /* storage blocked: the change still applies for this visit */
      }
      return next;
    });
  }, []);
  const reset = useCallback(() => set(DEFAULT_SETTINGS), [set]);

  const value = useMemo(() => ({ settings, set, reset, rates }), [settings, set, reset, rates]);
  return <SettingsContext.Provider value={value}>{children}</SettingsContext.Provider>;
}
