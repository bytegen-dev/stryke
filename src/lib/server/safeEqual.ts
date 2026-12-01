import { timingSafeEqual } from "node:crypto";

/** Whether two secrets are equal, compared in a way that takes the same time however many characters match (so the answer cannot be learned a character at a time). */
export function safeEqual(a: string, b: string): boolean {
  const x = Buffer.from(a);
  const y = Buffer.from(b);
  return x.length === y.length && timingSafeEqual(x, y);
}
