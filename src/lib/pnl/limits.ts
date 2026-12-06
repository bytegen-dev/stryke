/** What a saved P&L card background may be. Kept apart from the store so the page can use it without the server's code. */

/** The most one background may be (a picture is shrunk to the card's size before it is kept, so this is mostly for a GIF or a video), and how many an account keeps: one, and a new one replaces it. Every one kept is read from the database each time it is chosen, so both are small. */
export const MAX_BACKGROUND_BYTES = 1.5 * 1024 * 1024;
export const MAX_BACKGROUNDS = 1;
/** What may be kept: pictures, GIFs and short videos. */
export const BACKGROUND_TYPES = ["image/png", "image/jpeg", "image/webp", "image/gif", "video/mp4", "video/webm", "video/quicktime"];

export interface BackgroundMeta {
  id: string;
  name: string;
  mime: string;
  size: number;
  /** When it was last chosen (a number that only grows: newer is later). */
  lastUsedAt: number;
}
