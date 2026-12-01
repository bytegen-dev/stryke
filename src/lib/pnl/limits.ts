/** What a saved P&L card background may be. Kept apart from the store so the page can use it without the server's code. */

/** The most one background may be (a serverless request body is limited, so it cannot be more), and how many an account keeps (the one used longest ago goes when it is full). */
export const MAX_BACKGROUND_BYTES = 4 * 1024 * 1024;
export const MAX_BACKGROUNDS = 6;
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
