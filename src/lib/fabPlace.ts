/** Where the floating chat button sits: against the left or the right edge of the screen, at a height (the top of the button, in pixels) or, with none, at the bottom as it starts. */
export interface FabPlace {
  side: "left" | "right";
  y: number | null;
}

export const FAB_KEY = "stryke-chat-fab";
export const DEFAULT_PLACE: FabPlace = { side: "right", y: null };

/** How far the pointer must move, in pixels, before a press on the button is a drag and not a click. */
export const DRAG_SLOP = 6;

/** The place saved earlier, or the starting one when the saved text is missing or damaged. */
export function readPlace(raw: string | null): FabPlace {
  try {
    const v = JSON.parse(raw ?? "null") as { side?: unknown; y?: unknown } | null;
    if (!v || (v.side !== "left" && v.side !== "right")) return DEFAULT_PLACE;
    return { side: v.side, y: typeof v.y === "number" && Number.isFinite(v.y) ? v.y : null };
  } catch {
    return DEFAULT_PLACE;
  }
}

/** The edge the button hugs after being let go: the one its middle is nearer to. */
export const nearestSide = (centerX: number, viewportWidth: number): FabPlace["side"] => (centerX < viewportWidth / 2 ? "left" : "right");

/** A height kept on the screen: below the top bar (`top`) and above the bottom margin (`bottom`), for a button `height` tall. */
export function clampY(y: number, height: number, viewportHeight: number, top: number, bottom: number): number {
  const max = Math.max(top, viewportHeight - bottom - height);
  return Math.min(Math.max(y, top), max);
}
