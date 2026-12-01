/**
 * The sound with an in-app alert: a short chime made in the browser with Web Audio (no file to load). Its notes say what kind of alert it is: rising for good news, falling
 * for bad, a repeated note for a warning, one soft note for information. Browsers only allow sound after the visitor has touched the page, so the first touch unlocks it.
 */

export type Tone = "good" | "bad" | "warn" | "muted";

/** The notes of each chime, in hertz. */
export const CHIMES: Record<Tone, number[]> = {
  good: [659.25, 880],
  bad: [440, 329.63],
  warn: [523.25, 523.25],
  muted: [783.99],
};

/** From the volume setting (0 to 100) to how loud the sound is made. Squared, because loudness is heard on a curve, and never above a comfortable ceiling. */
export function gainFor(volume: number): number {
  const v = Math.min(100, Math.max(0, volume)) / 100;
  return v * v * 0.25;
}

let context: AudioContext | null = null;

/** Starts the audio engine. Call it from a click or a key press; it does nothing where there is no Web Audio. Resolves with the context when it is running. */
export async function unlockAudio(): Promise<AudioContext | null> {
  if (typeof window === "undefined") return null;
  try {
    const Ctor = window.AudioContext ?? (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
    if (!Ctor) return null;
    context ??= new Ctor();
    if (context.state === "suspended") await context.resume();
    return context.state === "running" ? context : null;
  } catch {
    return null;
  }
}

/** Plays the chime for a kind of alert at a volume (0 to 100). Resolves true when it played, false when it was silent (volume 0, or the browser has not allowed sound yet). */
export async function playChime(tone: Tone, volume: number): Promise<boolean> {
  const peak = gainFor(volume);
  if (peak <= 0) return false;
  const ctx = context && context.state === "running" ? context : await unlockAudio();
  if (!ctx) return false;
  CHIMES[tone].forEach((hz, i) => {
    const osc = ctx.createOscillator();
    const gain = ctx.createGain();
    const start = ctx.currentTime + i * 0.14;
    osc.type = "sine";
    osc.frequency.value = hz;
    gain.gain.setValueAtTime(0.0001, start);
    gain.gain.exponentialRampToValueAtTime(peak, start + 0.02);
    gain.gain.exponentialRampToValueAtTime(0.0001, start + 0.34);
    osc.connect(gain).connect(ctx.destination);
    osc.start(start);
    osc.stop(start + 0.38);
  });
  return true;
}
