/**
 * The viewer's settings: theme, reduced motion, high contrast, the currency amounts are shown in, and whether they are hidden. They live in localStorage and the
 * look ones are applied as attributes on <html> (data-theme, data-motion, data-contrast), which the stylesheet keys off. Pure logic here, so it is easy to test; the
 * browser-only parts are in SettingsProvider. The sound and pop-up settings are for the in-app alerts (see ToastHost). The theme parts are Replay's own (../dca-checker/src/lib/settings.ts).
 */

import { currencyByCode } from "./currencies.ts";
import { NATIVE } from "./displayMoney.ts";

export type ThemePref = "light" | "system" | "dark";
/** What the page is actually drawn in (the value of data-theme). */
export type Theme = "light" | "dark";

/** The accent colours to choose from: the colour of buttons, highlights and gains. The first is the brand's own and the default. `swatch` is the colour on the dark themes and `light` on the light theme (the same ones the stylesheet uses). */
export const ACCENTS = [
  { id: "mint", label: "Mint", swatch: "#3dffbd", light: "#0c8f69" },
  { id: "sky", label: "Sky", swatch: "#4cc2ff", light: "#0a7bbd" },
  { id: "violet", label: "Violet", swatch: "#a78bfa", light: "#6d4fd6" },
  { id: "pink", label: "Pink", swatch: "#f472b6", light: "#c2307f" },
  { id: "amber", label: "Amber", swatch: "#fbbf24", light: "#a16207" },
  { id: "red", label: "Red", swatch: "#ff5a45", light: "#c62f1c" },
  { id: "ice", label: "Ice", swatch: "#e6f1f5", light: "#1f2f36" },
] as const;
/** A preset, or the one colour the person picked themselves ("custom", with `customAccent`). */
export type AccentId = (typeof ACCENTS)[number]["id"] | "custom";
const ACCENT_IDS: string[] = [...ACCENTS.map((a) => a.id), "custom"];
/** The colour "custom" starts from until one is picked. */
export const DEFAULT_CUSTOM_ACCENT = "#ff8a3d";
const HEX = /^#[0-9a-f]{6}$/i;
/** The properties a custom accent sets on <html> (the presets are in the stylesheet instead). */
export const CUSTOM_VARS = ["--primary", "--primary-foreground", "--glow-a", "--cta-glow", "--cta-ring", "--selection"];

/**
 * What a custom accent sets, from its colour (`#rrggbb`) and the theme it is on: the colour itself on the dark theme, a darker one on the light theme so it stays readable, text on
 * it that is dark or light, whichever reads, and the glows in its colour. It uses nothing outside itself, because the script in <head> carries a copy of it.
 */
export function customAccentVars(hex: string, theme: string): Record<string, string> {
  const n = parseInt(hex.slice(1), 16);
  let r = (n >> 16) & 255;
  let g = (n >> 8) & 255;
  let b = n & 255;
  const light = theme === "light";
  if (light) {
    r = Math.round(r * 0.7);
    g = Math.round(g * 0.7);
    b = Math.round(b * 0.7);
  }
  const lum = (0.299 * r + 0.587 * g + 0.114 * b) / 255;
  const rgb = r + ", " + g + ", " + b;
  return {
    "--primary": "rgb(" + rgb + ")",
    "--primary-foreground": lum > 0.55 ? "#000000" : "#ffffff",
    "--glow-a": "rgba(" + rgb + ", " + (light ? 0.075 : 0.035) + ")",
    "--cta-glow": "rgba(" + rgb + ", " + (light ? 0.45 : 0.55) + ")",
    "--cta-ring": "rgba(" + rgb + ", 0.18)",
    "--selection": "rgba(" + rgb + ", " + (light ? 0.25 : 0.28) + ")",
  };
}
export const DEFAULT_ACCENT: AccentId = "mint";

export interface Settings {
  theme: ThemePref;
  /** The accent colour: mint (the brand's) or one of the others. */
  accent: AccentId;
  /** The colour picked for the "custom" accent, as `#rrggbb`. */
  customAccent: string;
  /** Turn off animations and transitions, whatever the system says. */
  reduceMotion: boolean;
  /** Stronger text, borders and focus rings, and no decorative backdrop. */
  highContrast: boolean;
  /** The currency amounts are shown in: the wallet's own coin (NATIVE), or the code of a fiat currency. */
  currency: string;
  /** The small line under each figure: "NONE" for no line, the wallet's own coin (NATIVE), or the code of a currency. */
  second: string;
  /** Show amounts as dots, for a screen others can see. */
  hideBalances: boolean;
  /** Show a message in the corner of the screen when an alert arrives while the app is open. */
  popups: boolean;
  /** Play a short sound with each of those messages. */
  sound: boolean;
  /** How loud the sound is, 0 to 100. */
  volume: number;
  /** Show the CoTrader chat button floating in the corner. The chat can still be opened from the Agents screen. */
  chatButton: boolean;
  /** Open the CoTrader chat pinned to the screen by default (wide screens only), instead of as a dialog over the page. */
  pinByDefault: boolean;
  /** Dim a chat pinned to the screen while the pointer is not on it (and it is not being typed in). On unless turned off. */
  fadePinned: boolean;
  /** How visible a faded chat is, in percent: never below the lowest, so it can always be seen. */
  fadeOpacity: number;
  /** Tell CoTraders the display name, so they can call the person by it. Off unless turned on: the name stays out of the chats. */
  shareName: boolean;
  /** Have Privy ask before its wallets sign a message or a paper trade. On unless turned off. Real-money transactions always ask, whatever this says. */
  confirmSigning: boolean;
}

/** The lowest and highest opacity a faded chat may be given, in percent. */
export const FADE_MIN = 20;
export const FADE_MAX = 90;

export const DEFAULT_SETTINGS: Settings = { theme: "system", accent: DEFAULT_ACCENT, customAccent: DEFAULT_CUSTOM_ACCENT, reduceMotion: false, highContrast: false, currency: "USD", second: NATIVE, hideBalances: false, popups: true, sound: true, volume: 60, chatButton: true, pinByDefault: true, fadePinned: true, fadeOpacity: 40, shareName: false, confirmSigning: true };
export const STORAGE_KEY = "replay-cotrader-settings";

/** Reads stored settings, ignoring anything that is not a known value. */
export function parseSettings(raw: string | null | undefined): Settings {
  if (!raw) return DEFAULT_SETTINGS;
  try {
    const p = JSON.parse(raw) as Partial<Settings> | null;
    return {
      // "black" was a third theme once; it is what Dark is now.
      theme: (p?.theme as string) === "black" ? "dark" : p?.theme === "light" || p?.theme === "dark" || p?.theme === "system" ? p.theme : DEFAULT_SETTINGS.theme,
      customAccent: typeof p?.customAccent === "string" && HEX.test(p.customAccent) ? p.customAccent.toLowerCase() : DEFAULT_CUSTOM_ACCENT,
      accent: typeof p?.accent === "string" && ACCENT_IDS.includes(p.accent) ? (p.accent as AccentId) : DEFAULT_ACCENT,
      reduceMotion: p?.reduceMotion === true,
      highContrast: p?.highContrast === true,
      currency: typeof p?.currency === "string" && currencyByCode(p.currency) ? p.currency.toUpperCase() : DEFAULT_SETTINGS.currency,
      second: p?.second === "NONE" ? "NONE" : typeof p?.second === "string" && currencyByCode(p.second) ? p.second.toUpperCase() : DEFAULT_SETTINGS.second,
      hideBalances: p?.hideBalances === true,
      popups: p?.popups !== false,
      sound: p?.sound !== false,
      chatButton: p?.chatButton !== false,
      pinByDefault: p?.pinByDefault !== false,
      fadePinned: p?.fadePinned !== false,
      shareName: p?.shareName === true,
      confirmSigning: p?.confirmSigning !== false,
      fadeOpacity: typeof p?.fadeOpacity === "number" && Number.isFinite(p.fadeOpacity) ? Math.min(FADE_MAX, Math.max(FADE_MIN, Math.round(p.fadeOpacity))) : DEFAULT_SETTINGS.fadeOpacity,
      volume: typeof p?.volume === "number" && Number.isFinite(p.volume) ? Math.min(100, Math.max(0, Math.round(p.volume))) : DEFAULT_SETTINGS.volume,
    };
  } catch {
    return DEFAULT_SETTINGS;
  }
}

/** "system" follows the device; the others are taken as they are. */
export function resolveTheme(pref: ThemePref, systemPrefersLight: boolean): Theme {
  return pref === "light" || (pref === "system" && systemPrefersLight) ? "light" : "dark";
}

/** Sets the attributes the stylesheet reads. */
export function applySettings(s: Settings, systemPrefersLight: boolean, root: HTMLElement): void {
  root.dataset.theme = resolveTheme(s.theme, systemPrefersLight);
  if (s.accent !== DEFAULT_ACCENT) root.dataset.accent = s.accent;
  else delete root.dataset.accent;
  // A custom accent is set on the page itself. High contrast keeps its own colours on the light theme.
  for (const v of CUSTOM_VARS) root.style.removeProperty(v);
  if (s.accent === "custom" && !(s.highContrast && root.dataset.theme === "light")) {
    for (const [k, v] of Object.entries(customAccentVars(s.customAccent, root.dataset.theme ?? "dark"))) root.style.setProperty(k, v);
  }
  if (s.reduceMotion) root.dataset.motion = "reduce";
  else delete root.dataset.motion;
  if (s.highContrast) root.dataset.contrast = "high";
  else delete root.dataset.contrast;
}

/**
 * The accent asked for in the address (`?accent=#ff0000`, `?accent=f00`, or a preset such as `?accent=violet`), and the address without it; null when none is asked for.
 * A `#` typed as it is cuts the address short, so a colour that lands after the `#` is read from there. It uses nothing outside itself, because the script in <head> carries a copy of it.
 */
export function accentFromUrl(search: string, hash: string, presets: string[]): { patch: { accent: string; customAccent?: string } | null; rest: string } | null {
  const query = new URLSearchParams(search);
  const given = query.get("accent");
  if (given === null) return null;
  const inHash = given === "" && /^#([0-9a-f]{3}|[0-9a-f]{6})$/i.test(hash);
  const value = (inHash ? hash : given).toLowerCase();
  const hex = /^#?([0-9a-f]{3}|[0-9a-f]{6})$/.exec(value);
  const patch = presets.indexOf(value) >= 0 ? { accent: value } : hex ? { accent: "custom", customAccent: "#" + (hex[1].length === 3 ? hex[1].replace(/./g, "$&$&") : hex[1]) } : null;
  query.delete("accent");
  const left = query.toString();
  return { patch, rest: (left ? "?" + left : "") + (inHash ? "" : hash) };
}

/**
 * Runs in <head> before the page paints, so the right theme is there from the first frame (no flash of dark on a light device). It does the same thing as
 * applySettings, written out as plain JavaScript. It also takes an accent from the address, saves it and drops it from the address, so that a later choice in Settings holds.
 */
export const HEAD_SCRIPT = `(function(){var r=document.documentElement;try{var s=JSON.parse(localStorage.getItem("${STORAGE_KEY}")||"{}");try{var a=(${accentFromUrl.toString()})(location.search,location.hash,${JSON.stringify(ACCENTS.map((x) => x.id))});if(a){if(a.patch){for(var p in a.patch)s[p]=a.patch[p];localStorage.setItem("${STORAGE_KEY}",JSON.stringify(s))}history.replaceState(history.state,"",location.pathname+a.rest)}}catch(e){}var t=s.theme==="black"?"dark":s.theme==="light"||s.theme==="dark"?s.theme:"system";var l=t==="light"||(t==="system"&&window.matchMedia("(prefers-color-scheme: light)").matches);r.dataset.theme=l?"light":"dark";if(${JSON.stringify(ACCENT_IDS)}.indexOf(s.accent)>0)r.dataset.accent=s.accent;if(s.accent==="custom"&&/^#[0-9a-f]{6}$/i.test(s.customAccent)&&!(s.highContrast===true&&r.dataset.theme==="light")){var v=(${customAccentVars.toString()})(s.customAccent,r.dataset.theme);for(var k in v)r.style.setProperty(k,v[k])}if(s.reduceMotion===true)r.dataset.motion="reduce";if(s.highContrast===true)r.dataset.contrast="high"}catch(e){r.dataset.theme="dark"}})();`;

/** True when animation should be skipped: the viewer's own toggle, or the system setting. (Replay's own helper.) */
export function motionReduced(): boolean {
  if (typeof window === "undefined") return false;
  return document.documentElement.dataset.motion === "reduce" || window.matchMedia("(prefers-reduced-motion: reduce)").matches;
}
