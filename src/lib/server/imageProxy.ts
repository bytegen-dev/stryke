import { isIP } from "node:net";
import { resolvesPublic } from "../agent/endpoint.ts";

/** The most a proxied picture may be, in bytes, and how many redirects are followed. */
export const MAX_PROXY_BYTES = 3 * 1024 * 1024;
const MAX_HOPS = 3;

/** A token picture's address as a URL, or null when it is not a plain public https address (a name, no credentials, not an IP, not a local name). */
export function cleanImageUrl(input: unknown): URL | null {
  if (typeof input !== "string" || input.length > 1000) return null;
  let u: URL;
  try {
    u = new URL(input.trim());
  } catch {
    return null;
  }
  const host = u.hostname.toLowerCase();
  if (u.protocol !== "https:" || u.username || u.password || !host.includes(".") || host === "localhost" || /\.(local|localhost|internal|lan|home|corp)$/.test(host) || isIP(host.replace(/^\[|\]$/g, "")) !== 0) return null;
  return u;
}

/** True for a picture type that is safe to send back as an image: not SVG (it can carry script). */
export const isSafeImageType = (type: string | null): boolean => !!type && /^image\/(png|jpe?g|webp|gif|avif|bmp|x-icon|vnd\.microsoft\.icon)\b/i.test(type);

/**
 * Fetches a token's picture for the page, so the page can draw it on a canvas (a picture from another site that does not allow it taints the canvas, and the card could not be
 * saved). Only public https addresses (each redirect is checked again), only picture types, and no more than MAX_PROXY_BYTES. Null when it cannot be had.
 */
export async function fetchImage(input: unknown): Promise<{ bytes: Uint8Array; type: string } | null> {
  let url = cleanImageUrl(input);
  for (let hop = 0; url && hop <= MAX_HOPS; hop++) {
    if (!(await resolvesPublic(url.hostname))) return null;
    const res = await fetch(url, { redirect: "manual", signal: AbortSignal.timeout(6000), headers: { accept: "image/*" } }).catch(() => null);
    if (!res) return null;
    if (res.status >= 300 && res.status < 400) {
      const next = res.headers.get("location");
      url = next ? cleanImageUrl(new URL(next, url).toString()) : null;
      continue;
    }
    const type = res.headers.get("content-type")?.split(";")[0].trim().toLowerCase() ?? null;
    if (!res.ok || !isSafeImageType(type) || !res.body) return null;
    const declared = Number(res.headers.get("content-length") ?? 0);
    if (declared > MAX_PROXY_BYTES) return null;
    const chunks: Uint8Array[] = [];
    let total = 0;
    const reader = res.body.getReader();
    for (;;) {
      const { done, value } = await reader.read();
      if (done) break;
      total += value.byteLength;
      if (total > MAX_PROXY_BYTES) {
        await reader.cancel().catch(() => undefined);
        return null;
      }
      chunks.push(value);
    }
    const bytes = new Uint8Array(total);
    let at = 0;
    for (const c of chunks) {
      bytes.set(c, at);
      at += c.byteLength;
    }
    return { bytes, type: type! };
  }
  return null;
}
