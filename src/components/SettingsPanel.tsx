"use client";

import { setDemo, useDemoMode } from "@/components/demo/demoMode";
import { Bell, BellRing, Bot, Check, Coins, FlaskConical, Palette, Pencil, Pipette, RotateCcw, Signature } from "lucide-react";
import { useTranslations } from "next-intl";
import { useEffect, useState } from "react";
import { LanguagePicker } from "@/components/LanguagePicker";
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
  const t = useTranslations("settings");
  const tg = useTranslations("guest");
  const demoMode = useDemoMode();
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
  const sample = settings.hideBalances ? t("hiddenSample") : fiat && rates ? t("rateSample", { amount: fmt(1, "USD") }) : fiat ? <Skeleton className="h-3 w-40" role="status" aria-label={t("gettingRate")} /> : t("nativeSample");

  return (
    <div className="flex max-w-3xl flex-col gap-6">
      <Section title={t("appearance")} icon={Palette}>
        <SettingRow title={t("theme")} text={t("themeText")}>
          <ThemeSelector className="w-full sm:w-[26rem]" />
        </SettingRow>
        <SettingRow title={t("language")} text={t("languageText")}>
          <LanguagePicker className="sm:w-72" />
        </SettingRow>
        <SettingRow title={t("accent")} text={t("accentText")}>
          <div role="radiogroup" aria-label={t("accent")} className="flex flex-wrap gap-2">
            {ACCENTS.map((a) => {
              const on = settings.accent === a.id;
              return (
                <button key={a.id} type="button" role="radio" aria-checked={on} aria-label={t(`accents.${a.id}`)} title={t(`accents.${a.id}`)} onClick={() => set({ accent: a.id })} className={cn("grid size-9 place-items-center border transition-colors", on ? "border-foreground" : "border-border hover:border-primary/50")}>
                  {/* The colour the current theme uses: both are drawn, and the theme decides which one shows. */}
                  <span className="relative grid size-6 place-items-center ring-1 ring-inset ring-foreground/25">
                    <span className={cn("absolute inset-0 grid place-items-center [[data-theme=light]_&]:hidden", inkOn(a.swatch))} style={{ backgroundColor: a.swatch }}>{on && <Check className="size-4" aria-hidden />}</span>
                    <span className={cn("absolute inset-0 hidden place-items-center [[data-theme=light]_&]:grid", inkOn(a.light))} style={{ backgroundColor: a.light }}>{on && <Check className="size-4" aria-hidden />}</span>
                  </span>
                </button>
              );
            })}
            {/* One colour of their own: this swatch opens the colour picker, and the colour picked becomes the accent. */}
            <label title={settings.accent === "custom" ? t("editColor") : t("pickColor")} className={cn("relative grid size-9 cursor-pointer place-items-center border transition-colors focus-within:border-primary", settings.accent === "custom" ? "border-foreground" : "border-border hover:border-primary/50")}>
              <span className="grid size-6 place-items-center ring-1 ring-inset ring-foreground/25" style={{ background: settings.accent === "custom" ? settings.customAccent : "conic-gradient(#f87171, #fbbf24, #4ade80, #38bdf8, #a78bfa, #f472b6, #f87171)" }}>
                {settings.accent === "custom" ? <Pencil className={cn("size-3.5", inkOn(settings.customAccent))} aria-hidden /> : <Pipette className="size-3.5 text-black" aria-hidden />}
              </span>
              <input type="color" aria-label={t("customAccent")} value={settings.customAccent} onChange={(e) => set({ accent: "custom", customAccent: e.target.value.toLowerCase() })} className="absolute inset-0 size-full cursor-pointer opacity-0" />
            </label>
            {settings.accent === "custom" && <span className="inline-flex h-9 items-center px-1 font-mono text-xs text-muted-foreground">{settings.customAccent}</span>}
          </div>
        </SettingRow>
        <SettingRow title={t("highContrast")} text={t("highContrastText")}>
          <Toggle on={settings.highContrast} onChange={(highContrast) => set({ highContrast })} label={t("highContrast")} />
        </SettingRow>
        <SettingRow title={t("reduceMotion")} text={t("reduceMotionText")}>
          <Toggle on={settings.reduceMotion} onChange={(reduceMotion) => set({ reduceMotion })} label={t("reduceMotion")} />
        </SettingRow>
      </Section>

      <Section id="cotrader" title={t("cotrader")} icon={Bot} className={cn("transition-[box-shadow,border-color] duration-700", lit === "cotrader" && "border-primary shadow-[0_0_0_3px_color-mix(in_srgb,var(--primary)_35%,transparent)]")}>
        <SettingRow title={t("shareName")} text={t("shareNameText")}>
          <Toggle on={settings.shareName} onChange={(shareName) => set({ shareName })} label={t("shareName")} />
        </SettingRow>
        <SettingRow title={t("chatButton")} text={t("chatButtonText")}>
          <Toggle on={settings.chatButton} onChange={(chatButton) => set({ chatButton })} label={t("chatButton")} />
        </SettingRow>
        <SettingRow title={t("pinByDefault")} text={t("pinByDefaultText")}>
          <Toggle on={settings.pinByDefault} onChange={(pinByDefault) => set({ pinByDefault })} label={t("pinByDefault")} />
        </SettingRow>
        <SettingRow title={t("fadePinned")} text={t("fadePinnedText")}>
          <Toggle on={settings.fadePinned} onChange={(fadePinned) => set({ fadePinned })} label={t("fadePinned")} />
        </SettingRow>
        <SettingRow title={t("fadeLevel")} dim={!settings.fadePinned} text={settings.fadePinned ? t("visible", { percent: settings.fadeOpacity }) : t("fadingOff")}>
          <div className="w-full sm:w-72">
            <Slider value={settings.fadeOpacity} onChange={(fadeOpacity) => set({ fadeOpacity })} min={FADE_MIN} max={FADE_MAX} label={t("fadeLevel")} disabled={!settings.fadePinned} />
          </div>
        </SettingRow>
      </Section>

      <Section title={t("amounts")} icon={Coins}>
        <SettingRow title={t("mainCurrency")} text={sample}>
          <CurrencyPicker
            value={settings.currency}
            ariaLabel={t("mainCurrency")}
            onChange={(currency) => set({ currency, second: currency === settings.second ? complement(currency) : settings.second })}
            className="sm:w-72"
          />
        </SettingRow>
        <SettingRow title={t("secondCurrency")} text={t("secondCurrencyText")}>
          <CurrencyPicker
            value={settings.second}
            ariaLabel={t("secondCurrency")}
            none={t("none")}
            onChange={(second) => set({ second, currency: second === settings.currency ? complement(second) : settings.currency })}
            className="sm:w-72"
          />
        </SettingRow>
        <SettingRow title={t("hideBalances")} text={t("hideBalancesText")}>
          <Toggle on={settings.hideBalances} onChange={(hideBalances) => set({ hideBalances })} label={t("hideBalances")} />
        </SettingRow>
      </Section>

      <Section title={t("signing")} icon={Signature}>
        <SettingRow title={t("confirmSigning")} text={t("confirmSigningText")}>
          <Toggle on={settings.confirmSigning} onChange={(confirmSigning) => set({ confirmSigning })} label={t("confirmSigning")} />
        </SettingRow>
      </Section>

      <Section title={tg("tag")} icon={FlaskConical}>
        <SettingRow title={tg("enter")} text={tg("settingsText")}>
          <Toggle label={tg("enter")} on={demoMode === true} onChange={setDemo} />
        </SettingRow>
      </Section>

      <DemoRulesDialog open={rules === "spot"} onClose={() => setRules(null)} />
      <PerpRulesDialog scope="demo" open={rules === "demo"} onClose={() => setRules(null)} />
      <PerpRulesDialog scope="live" open={rules === "live"} onClose={() => setRules(null)} />
      <Section title={t("alertsInApp")} icon={BellRing}>
        <SettingRow title={t("popups")} text={t("popupsText")}>
          <Toggle on={settings.popups} onChange={(popups) => set({ popups })} label={t("popups")} />
        </SettingRow>
        <SettingRow title={t("demoSpot")} text={t("demoSpotText")}>
          <div className="flex items-center gap-4">
            <button type="button" onClick={() => setRules("spot")} className="whitespace-nowrap text-sm font-bold underline underline-offset-4 hover:text-primary">
              {t("editRules")}
            </button>
            <Toggle on={demo.on} onChange={(on) => setDemoAlerts({ on })} label={t("demoSpot")} />
          </div>
        </SettingRow>
        <SettingRow title={t("demoPerps")} text={t("demoPerpsText")}>
          <div className="flex items-center gap-4">
            <button type="button" onClick={() => setRules("demo")} className="whitespace-nowrap text-sm font-bold underline underline-offset-4 hover:text-primary">
              {t("editRules")}
            </button>
            <Toggle on={demoPerps.on} onChange={(on) => setPerpAlerts("demo", { on })} label={t("demoPerps")} />
          </div>
        </SettingRow>
        <SettingRow title={t("livePerps")} text={t("livePerpsText")}>
          <div className="flex items-center gap-4">
            <button type="button" onClick={() => setRules("live")} className="whitespace-nowrap text-sm font-bold underline underline-offset-4 hover:text-primary">
              {t("editRules")}
            </button>
            <Toggle on={livePerps.on} onChange={(on) => setPerpAlerts("live", { on })} label={t("livePerps")} />
          </div>
        </SettingRow>
        <SettingRow title={t("sound")} dim={!settings.popups} text={t("soundText")}>
          <Toggle on={settings.sound} onChange={(sound) => set({ sound })} label={t("sound")} disabled={!settings.popups} />
        </SettingRow>
        <SettingRow title={t("volume")} dim={!settings.popups || !settings.sound} text={!settings.popups ? t("popupsOff") : settings.sound ? `${settings.volume}%` : t("soundOff")}>
          <div className="flex w-full items-center gap-4 sm:w-72">
            <Slider value={settings.volume} onChange={(volume) => set({ volume })} label={t("volume")} disabled={!settings.popups || !settings.sound} />
            <button
              type="button"
              disabled={!settings.popups || !settings.sound}
              onClick={() => {
                // Plays the chime for the volume as it is now, and shows a sample message, so both can be judged.
                void playChime("good", settings.volume);
                if (settings.popups) pushToast({ id: `sample:${Date.now()}`, title: t("sampleTitle"), body: t("sampleBody"), tone: "good", kind: "trim", href: "/alerts", silent: true });
              }}
              className="shrink-0 text-sm font-bold underline underline-offset-4 hover:text-primary disabled:pointer-events-none disabled:opacity-40"
            >
              {t("tryIt")}
            </button>
          </div>
        </SettingRow>
      </Section>

      <Section id="notifications" title={t("notifications")} icon={Bell} className={cn("transition-[box-shadow,border-color] duration-700", lit === "notifications" && "border-primary shadow-[0_0_0_3px_color-mix(in_srgb,var(--primary)_35%,transparent)]")}>
        <SettingRow title={t("deviceAlerts")} text={t("deviceAlertsText")}>
          <div className="flex flex-col gap-1 sm:items-end">
            <NotifyToggle />
            <InstallButton />
          </div>
        </SettingRow>
      </Section>

      <button type="button" onClick={reset} className="inline-flex w-fit items-center gap-2 text-sm text-muted-foreground underline underline-offset-4 transition-colors hover:text-foreground">
        <RotateCcw className="size-4" aria-hidden /> {t("reset")}
      </button>
    </div>
  );
}
