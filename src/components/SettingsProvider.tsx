"use client";

import { createContext, useCallback, useContext, useEffect, useMemo, useState } from "react";
import { showMoney, type Rates } from "@/lib/displayMoney.ts";
import { applySettings, DEFAULT_SETTINGS, parseSettings, STORAGE_KEY, type Settings } from "@/lib/settings.ts";

interface Ctx {
  settings: Settings;
  set: (patch: Partial<Settings>) => void;
  reset: () => void;
  /** The dollar price of SOL and the exchange rates, once known (only fetched while a fiat currency is chosen). */
  rates: Rates | null;
}

const SettingsContext = createContext<Ctx>({ settings: DEFAULT_SETTINGS, set: () => {}, reset: () => {}, rates: null });
export const useSettings = () => useContext(SettingsContext);

/** Shows an amount of SOL the way the viewer chose: their currency, or dots when balances are hidden. */
export function useMoney(): (sol: number) => string {
  const { settings, rates } = useSettings();
  return useCallback((sol: number) => showMoney(sol, { currency: settings.currency, rates, hide: settings.hideBalances }), [settings.currency, settings.hideBalances, rates]);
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

  // The rates, while they are needed and the page is in view.
  const fiat = loaded && settings.currency !== "SOL";
  useEffect(() => {
    if (!fiat) return;
    let alive = true;
    const load = async () => {
      try {
        const j = (await (await fetch("/api/rates")).json()) as { solUsd: number | null; perUsd: Record<string, number> };
        if (alive && j.solUsd) setRates({ solUsd: j.solUsd, perUsd: j.perUsd });
      } catch {
        /* amounts stay in SOL until the rates arrive */
      }
    };
    void load();
    const timer = setInterval(() => document.visibilityState === "visible" && void load(), 60_000);
    return () => {
      alive = false;
      clearInterval(timer);
    };
  }, [fiat]);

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
