"use client";

import { Bell, BellRing, Bot, Check, Coins, Palette, Pencil, Pipette, RotateCcw, Signature } from "lucide-react";
import { useEffect, useState } from "react";
import { CurrencyPicker } from "@/components/CurrencyPicker";
import { playChime } from "@/lib/sound.ts";
import { pushToast } from "@/lib/toasts.ts";
import { PerpRulesDialog } from "@/components/perps/PerpRulesDialog";
import { setPerpAlerts, usePerpAlerts } from "@/components/perps/perpAlertsStore";
import { DemoRulesDialog } from "@/components/paper/DemoAlertsBanner";
import { setDemoAlerts, useDemoAlerts } from "@/components/paper/demoAlertsStore";
import { InstallButton } from "@/components/InstallButton";
import { Section, SettingRow, Toggle } from "@/components/kit/kit";
import { Slider } from "@/components/kit/Slider";
import { ACCENTS, FADE_MAX, FADE_MIN } from "@/lib/settings.ts";
import { NotifyToggle } from "@/components/NotifyToggle";
import { useMoney, useSettings } from "@/components/SettingsProvider";
import { NATIVE } from "@/lib/displayMoney.ts";
import { ThemeSelector } from "@/components/ThemeSelector";
import { Skeleton } from "@/components/ui/skeleton";
import { cn } from "@/lib/utils";

/** The currency to show when the other picker is set to `code`, so the two never match. NATIVE pairs with USD, anything else pairs with NATIVE. */
const complement = (code: string) => (code === NATIVE ? "USD" : NATIVE);

/** Black or white, whichever reads better on a colour (`#rrggbb`), for a mark drawn on top of it. */
const inkOn = (hex: string | undefined) => {
  if (!hex || !/^#[0-9a-f]{6}$/i.test(hex)) return "text-white"; // not a colour (yet): the settings screen still opens
  const n = parseInt(hex.slice(1), 16);
  return (0.299 * ((n >> 16) & 255) + 0.587 * ((n >> 8) & 255) + 0.114 * (n & 255)) / 255 > 0.55 ? "text-black" : "text-white";
};

/** The Settings screen. Everything here is saved in this browser and applies at once. */
export function SettingsPanel() {
  const { settings, set, reset, rates } = useSettings();
  const demo = useDemoAlerts();
  const demoPerps = usePerpAlerts("demo");
  const livePerps = usePerpAlerts("live");
  const [rules, setRules] = useState<"spot" | "demo" | "live" | null>(null);
  const fmt = useMoney();
  // "/settings?highlight=notifications" (from the Alerts screen) or "highlight=cotrader" (from a chat's menu) scrolls to that box and lights it for a few seconds.
  const [lit, setLit] = useState<string | null>(null);
  useEffect(() => {
    const target = new URLSearchParams(window.location.search).get("highlight");
    if (target !== "notifications" && target !== "cotrader") return;
    window.history.replaceState(null, "", window.location.pathname);
    const start = setTimeout(() => {
      document.getElementById(target)?.scrollIntoView({ block: "center", behavior: "smooth" });
      setLit(target);
    }, 250);
    const stop = setTimeout(() => setLit(null), 3600);
    return () => {
      clearTimeout(start);
      clearTimeout(stop);
    };
  }, []);
  const fiat = settings.currency !== NATIVE;
  const sample = settings.hideBalances ? "Hidden while balances are hidden" : fiat && rates ? `1 USD is about ${fmt(1, "USD")}` : fiat ? <Skeleton className="h-3 w-40" role="status" aria-label="Getting the rate" /> : "Amounts are shown in each wallet's own coin";

  return (
    <div className="flex max-w-3xl flex-col gap-6">
      <Section title="Appearance" icon={Palette}>
        <SettingRow title="Theme" text="Light, dark, or follow your device.">
          <ThemeSelector className="w-full sm:w-[26rem]" />
        </SettingRow>
        <SettingRow title="Accent color" text="The color of buttons, highlights and gains.">
          <div role="radiogroup" aria-label="Accent color" className="flex flex-wrap gap-2">
            {ACCENTS.map((a) => {
              const on = settings.accent === a.id;
              return (
                <button key={a.id} type="button" role="radio" aria-checked={on} aria-label={a.label} title={a.label} onClick={() => set({ accent: a.id })} className={cn("grid size-9 place-items-center border transition-colors", on ? "border-foreground" : "border-border hover:border-primary/50")}>
                  {/* The colour the current theme uses: both are drawn, and the theme decides which one shows. */}
                  <span className="relative grid size-6 place-items-center ring-1 ring-inset ring-foreground/25">
                    <span className={cn("absolute inset-0 grid place-items-center [[data-theme=light]_&]:hidden", inkOn(a.swatch))} style={{ backgroundColor: a.swatch }}>{on && <Check className="size-4" aria-hidden />}</span>
                    <span className={cn("absolute inset-0 hidden place-items-center [[data-theme=light]_&]:grid", inkOn(a.light))} style={{ backgroundColor: a.light }}>{on && <Check className="size-4" aria-hidden />}</span>
                  </span>
                </button>
              );
            })}
            {/* One colour of their own: this swatch opens the colour picker, and the colour picked becomes the accent. */}
            <label title={settings.accent === "custom" ? "Edit your color" : "Pick your own color"} className={cn("relative grid size-9 cursor-pointer place-items-center border transition-colors focus-within:border-primary", settings.accent === "custom" ? "border-foreground" : "border-border hover:border-primary/50")}>
              <span className="grid size-6 place-items-center ring-1 ring-inset ring-foreground/25" style={{ background: settings.accent === "custom" ? settings.customAccent : "conic-gradient(#f87171, #fbbf24, #4ade80, #38bdf8, #a78bfa, #f472b6, #f87171)" }}>
                {settings.accent === "custom" ? <Pencil className={cn("size-3.5", inkOn(settings.customAccent))} aria-hidden /> : <Pipette className="size-3.5 text-black" aria-hidden />}
              </span>
              <input type="color" aria-label="Custom accent color" value={settings.customAccent} onChange={(e) => set({ accent: "custom", customAccent: e.target.value.toLowerCase() })} className="absolute inset-0 size-full cursor-pointer opacity-0" />
            </label>
            {settings.accent === "custom" && <span className="inline-flex h-9 items-center px-1 font-mono text-xs text-muted-foreground">{settings.customAccent}</span>}
          </div>
        </SettingRow>
        <SettingRow title="High contrast" text="Stronger text, borders and focus rings, and a plain background.">
          <Toggle on={settings.highContrast} onChange={(highContrast) => set({ highContrast })} label="High contrast" />
        </SettingRow>
        <SettingRow title="Reduce animations" text="Turns off movement and transitions across the app.">
          <Toggle on={settings.reduceMotion} onChange={(reduceMotion) => set({ reduceMotion })} label="Reduce animations" />
        </SettingRow>
      </Section>

      <Section id="cotrader" title="CoTrader" icon={Bot} className={cn("transition-[box-shadow,border-color] duration-700", lit === "cotrader" && "border-primary shadow-[0_0_0_3px_color-mix(in_srgb,var(--primary)_35%,transparent)]")}>
        <SettingRow title="Tell CoTraders my name" text="Lets your CoTraders call you by your display name. While it's off, they don't know it.">
          <Toggle on={settings.shareName} onChange={(shareName) => set({ shareName })} label="Tell CoTraders my name" />
        </SettingRow>
        <SettingRow title="Floating action button" text="The button in the corner that opens your CoTrader. You can still chat from the Agents screen.">
          <Toggle on={settings.chatButton} onChange={(chatButton) => set({ chatButton })} label="Floating action button" />
        </SettingRow>
        <SettingRow title="Open chats pinned" text="On a wide screen, chats open pinned to the screen instead of as a dialog over the page. You can still unpin one with the pin button.">
          <Toggle on={settings.pinByDefault} onChange={(pinByDefault) => set({ pinByDefault })} label="Open chats pinned" />
        </SettingRow>
        <SettingRow title="Fade pinned chats" text="A chat pinned to the screen dims while you aren't pointing at it or typing in it, so the page behind stays easy to read.">
          <Toggle on={settings.fadePinned} onChange={(fadePinned) => set({ fadePinned })} label="Fade pinned chats" />
        </SettingRow>
        <SettingRow title="Fade level" dim={!settings.fadePinned} text={settings.fadePinned ? `${settings.fadeOpacity}% visible` : "Fading is off"}>
          <div className="w-full sm:w-72">
            <Slider value={settings.fadeOpacity} onChange={(fadeOpacity) => set({ fadeOpacity })} min={FADE_MIN} max={FADE_MAX} label="Fade level" disabled={!settings.fadePinned} />
          </div>
        </SettingRow>
      </Section>

      <Section title="Amounts" icon={Coins}>
        <SettingRow title="Main currency" text={sample}>
          <CurrencyPicker
            value={settings.currency}
            ariaLabel="Main currency"
            onChange={(currency) => set({ currency, second: currency === settings.second ? complement(currency) : settings.second })}
            className="sm:w-72"
          />
        </SettingRow>
        <SettingRow title="Second currency" text="The small line under each amount.">
          <CurrencyPicker
            value={settings.second}
            ariaLabel="Second currency"
            none="None"
            onChange={(second) => set({ second, currency: second === settings.currency ? complement(second) : settings.currency })}
            className="sm:w-72"
          />
        </SettingRow>
        <SettingRow title="Hide balances" text="Shows dots instead of amounts, for when someone else can see your screen. Gains and losses in percent stay visible.">
          <Toggle on={settings.hideBalances} onChange={(hideBalances) => set({ hideBalances })} label="Hide balances" />
        </SettingRow>
      </Section>

      <Section title="Signing" icon={Signature}>
        <SettingRow title="Confirm before signing" text="Your Privy wallets ask before they sign a message or a demo trade. Turned off, they sign straight away. Real-money transactions always ask.">
          <Toggle on={settings.confirmSigning} onChange={(confirmSigning) => set({ confirmSigning })} label="Confirm before signing" />
        </SettingRow>
      </Section>

      <DemoRulesDialog open={rules === "spot"} onClose={() => setRules(null)} />
      <PerpRulesDialog scope="demo" open={rules === "demo"} onClose={() => setRules(null)} />
      <PerpRulesDialog scope="live" open={rules === "live"} onClose={() => setRules(null)} />
      <Section title="Alerts in the app" icon={BellRing}>
        <SettingRow title="Pop-ups" text="A message in the top right corner when an alert arrives while you are in the app.">
          <Toggle on={settings.popups} onChange={(popups) => set({ popups })} label="Pop-ups" />
        </SettingRow>
        <SettingRow title="Demo spot alerts" text="Get told when a demo position meets a rule, while the app is open. Off until you turn it on.">
          <div className="flex items-center gap-4">
            <button type="button" onClick={() => setRules("spot")} className="whitespace-nowrap text-sm font-bold underline underline-offset-4 hover:text-primary">
              Edit the rules
            </button>
            <Toggle on={demo.on} onChange={(on) => setDemoAlerts({ on })} label="Demo spot alerts" />
          </div>
        </SettingRow>
        <SettingRow title="Demo perps alerts" text="Get told when a demo perp loses or gains a set share of its margin, or nears liquidation. Off until you turn it on.">
          <div className="flex items-center gap-4">
            <button type="button" onClick={() => setRules("demo")} className="whitespace-nowrap text-sm font-bold underline underline-offset-4 hover:text-primary">
              Edit the rules
            </button>
            <Toggle on={demoPerps.on} onChange={(on) => setPerpAlerts("demo", { on })} label="Demo perps alerts" />
          </div>
        </SettingRow>
        <SettingRow title="Live perps alerts" text="The same for your real Hyperliquid positions. Off until you turn it on.">
          <div className="flex items-center gap-4">
            <button type="button" onClick={() => setRules("live")} className="whitespace-nowrap text-sm font-bold underline underline-offset-4 hover:text-primary">
              Edit the rules
            </button>
            <Toggle on={livePerps.on} onChange={(on) => setPerpAlerts("live", { on })} label="Live perps alerts" />
          </div>
        </SettingRow>
        <SettingRow title="Sound" dim={!settings.popups} text="A short sound with each pop-up. Rising for good news, falling for bad.">
          <Toggle on={settings.sound} onChange={(sound) => set({ sound })} label="Sound" disabled={!settings.popups} />
        </SettingRow>
        <SettingRow title="Volume" dim={!settings.popups || !settings.sound} text={!settings.popups ? "Pop-ups are off" : settings.sound ? `${settings.volume}%` : "Sound is off"}>
          <div className="flex w-full items-center gap-4 sm:w-72">
            <Slider value={settings.volume} onChange={(volume) => set({ volume })} label="Volume" disabled={!settings.popups || !settings.sound} />
            <button
              type="button"
              disabled={!settings.popups || !settings.sound}
              onClick={() => {
                // Plays the chime for the volume as it is now, and shows a sample message, so both can be judged.
                void playChime("good", settings.volume);
                if (settings.popups) pushToast({ id: `sample:${Date.now()}`, title: "This is how an alert looks", body: "A message like this appears when one of your rules is met.", tone: "good", kind: "trim", href: "/alerts", silent: true });
              }}
              className="shrink-0 text-sm font-bold underline underline-offset-4 hover:text-primary disabled:pointer-events-none disabled:opacity-40"
            >
              Try it
            </button>
          </div>
        </SettingRow>
      </Section>

      <Section id="notifications" title="Notifications" icon={Bell} className={cn("transition-[box-shadow,border-color] duration-700", lit === "notifications" && "border-primary shadow-[0_0_0_3px_color-mix(in_srgb,var(--primary)_35%,transparent)]")}>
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
