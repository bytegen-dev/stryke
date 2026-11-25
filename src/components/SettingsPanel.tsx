"use client";

import { Bell, Eye, Palette, RotateCcw } from "lucide-react";
import { InstallButton } from "@/components/InstallButton";
import { Section, SettingRow, Toggle } from "@/components/kit/kit";
import { NotifyToggle } from "@/components/NotifyToggle";
import { useMoney, useSettings } from "@/components/SettingsProvider";
import { ThemeSelector } from "@/components/ThemeSelector";
import { CURRENCIES } from "@/lib/settings.ts";

/** The Settings screen. Everything here is saved in this browser and applies at once. */
export function SettingsPanel() {
  const { settings, set, reset, rates } = useSettings();
  const fmt = useMoney();
  const fiat = settings.currency !== "SOL";
  const sample = settings.hideBalances ? "Hidden while balances are hidden" : fiat && rates ? `1 SOL is about ${fmt(1)}` : fiat ? "Loading the rate…" : "Amounts are shown in SOL";

  return (
    <div className="flex max-w-3xl flex-col gap-6">
      <Section title="Appearance" icon={Palette}>
        <SettingRow title="Theme" text="Light, dark, or follow your device.">
          <ThemeSelector className="w-full sm:w-72" />
        </SettingRow>
        <SettingRow title="High contrast" text="Stronger text, borders and focus rings, and a plain background.">
          <Toggle on={settings.highContrast} onChange={(highContrast) => set({ highContrast })} label="High contrast" />
        </SettingRow>
        <SettingRow title="Reduce animations" text="Turns off movement and transitions across the app.">
          <Toggle on={settings.reduceMotion} onChange={(reduceMotion) => set({ reduceMotion })} label="Reduce animations" />
        </SettingRow>
      </Section>

      <Section title="Amounts" icon={Eye}>
        <SettingRow title="Currency" text={sample}>
          <select
            value={settings.currency}
            onChange={(e) => set({ currency: e.target.value })}
            aria-label="Currency"
            className="h-10 w-full rounded-none border border-input bg-background px-3 text-sm font-bold outline-none focus-visible:border-ring sm:w-72"
          >
            {CURRENCIES.map((c) => (
              <option key={c.code} value={c.code}>
                {c.code} · {c.name}
              </option>
            ))}
          </select>
        </SettingRow>
        <SettingRow title="Hide balances" text="Shows dots instead of amounts, for when someone else can see your screen. Gains and losses in percent stay visible.">
          <Toggle on={settings.hideBalances} onChange={(hideBalances) => set({ hideBalances })} label="Hide balances" />
        </SettingRow>
      </Section>

      <Section title="Notifications" icon={Bell}>
        <SettingRow title="Alerts on this device" text="Get a notification when a rule is met or a watched wallet opens a position, even when the app is closed.">
          <div className="flex flex-col gap-1 sm:items-end">
            <NotifyToggle />
            <InstallButton />
          </div>
        </SettingRow>
      </Section>

      <button type="button" onClick={reset} className="inline-flex w-fit items-center gap-2 text-sm text-muted-foreground underline underline-offset-4 transition-colors hover:text-foreground">
        <RotateCcw className="size-4" aria-hidden /> Reset settings
      </button>
    </div>
  );
}
