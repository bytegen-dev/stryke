import type { AlertKind } from "./cotrader/rules.ts";
import type { Tone } from "./sound.ts";

/** One message for the corner of the screen. `id` keeps the same message from appearing twice. */
export interface ToastItem {
  id: string;
  title: string;
  body?: string;
  tone: Tone;
  /** Which alert kind's icon to show; "info" for a plain message. */
  kind: AlertKind | "info";
  /** Where tapping it goes. */
  href?: string;
  /** Does not play a sound (a batch plays one for all of them). */
  silent?: boolean;
  /** Something to do when it is tapped, besides going to `href` (for example opening the chat). */
  onOpen?: () => void;
}

type Listener = (t: ToastItem) => void;
const listeners = new Set<Listener>();

/** Shows a message. Does nothing when no screen is listening (before sign-in, or in a test). */
export function pushToast(t: ToastItem): void {
  listeners.forEach((l) => l(t));
}

/** The host listens here. Returns the way to stop. */
export function onToast(l: Listener): () => void {
  listeners.add(l);
  return () => {
    listeners.delete(l);
  };
}
