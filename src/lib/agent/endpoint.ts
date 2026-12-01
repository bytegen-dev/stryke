import { lookup } from "node:dns/promises";
import { isIP } from "node:net";

/**
 * Where a person's own provider may be. The server calls whatever address they give, so it must never be one inside our own network (the machine itself, a private
 * range, a cloud metadata address): only a public https address with a name is accepted.
 */

/** The address as a clean `https://host/path`, or null when it is not an acceptable public one. */
export function cleanBaseUrl(input: unknown): string | null {
  if (typeof input !== "string") return null;
  let u: URL;
  try {
    u = new URL(input.trim());
  } catch {
    return null;
  }
  if (u.protocol !== "https:" || u.username || u.password || u.search || u.hash) return null;
  const host = u.hostname.toLowerCase();
  if (!host.includes(".") || host === "localhost" || /\.(local|localhost|internal|lan|home|corp)$/.test(host) || isIP(host.replace(/^\[|\]$/g, "")) !== 0) return null;
  return `${u.origin}${u.pathname.replace(/\/+$/, "")}`;
}

/** True when an IP address is one that is not on the public internet. */
export function isPrivateAddress(ip: string): boolean {
  const v4 = ip.startsWith("::ffff:") ? ip.slice(7) : ip;
  if (isIP(v4) === 4) {
    const [a, b] = v4.split(".").map(Number);
    return a === 0 || a === 10 || a === 127 || a >= 224 || (a === 100 && b >= 64 && b <= 127) || (a === 169 && b === 254) || (a === 172 && b >= 16 && b <= 31) || (a === 192 && b === 168) || (a === 192 && b === 0) || (a === 198 && (b === 18 || b === 19));
  }
  const v6 = ip.toLowerCase();
  return v6 === "::" || v6 === "::1" || v6.startsWith("fc") || v6.startsWith("fd") || /^fe[89ab]/.test(v6);
}

/** True when every address the name points to is public. A name that does not resolve is not. */
export async function resolvesPublic(host: string): Promise<boolean> {
  try {
    const found = await lookup(host, { all: true });
    return found.length > 0 && found.every((a) => !isPrivateAddress(a.address));
  } catch {
    return false;
  }
}
