import { createHmac, randomBytes, timingSafeEqual } from "node:crypto";

/**
 * The message a wallet signs to sign in. It names the site, the wallet and a nonce, and it expires in five minutes. The nonce carries a tag only this server can make
 * (a keyed hash of the site, wallet, random part and expiry), so a message is known to be one this server issued without the server remembering it; and the nonce is
 * recorded when used, so a signed message works once. Signing sends no transaction and costs nothing.
 */

export const CHALLENGE_SECONDS = 300;

/** What a signed message is for. The purpose is part of the message and of the tag, so a signature made for one cannot be used for the other. */
export type Purpose = "signin" | "watch";

const tag = (secret: string, purpose: Purpose, domain: string, address: string, random: string, expiresAt: number) =>
  createHmac("sha256", secret).update(`${purpose}|${domain}|${address}|${random}|${expiresAt}`).digest("base64url").slice(0, 22);

const LINES: Record<Purpose, { header: string; body: string }> = {
  signin: { header: "wants you to sign in with your Solana account:", body: "Sign in to Replay Co-trader. This only proves the wallet is yours: it sends no transaction and costs nothing." },
  watch: { header: "wants you to prove you control this Solana account:", body: "Prove this wallet is yours so Replay Co-trader can watch it. It sends no transaction and costs nothing." },
};

export interface Challenge {
  message: string;
  nonce: string;
  /** Seconds since 1970. */
  expiresAt: number;
}

export function createChallenge(o: { address: string; domain: string; secret: string; now: number; purpose?: Purpose }): Challenge {
  const purpose = o.purpose ?? "signin";
  const expiresAt = o.now + CHALLENGE_SECONDS;
  const random = randomBytes(16).toString("base64url");
  const nonce = `${random}.${tag(o.secret, purpose, o.domain, o.address, random, expiresAt)}`;
  const iso = (t: number) => new Date(t * 1000).toISOString();
  const message = [
    `${o.domain} ${LINES[purpose].header}`,
    o.address,
    "",
    LINES[purpose].body,
    "",
    `Nonce: ${nonce}`,
    `Issued At: ${iso(o.now)}`,
    `Expires At: ${iso(expiresAt)}`,
  ].join("\n");
  return { message, nonce, expiresAt };
}

export type Checked = { ok: true; address: string; nonce: string; expiresAt: number } | { ok: false; reason: "malformed" | "wrong-domain" | "expired" | "not-ours" };

/** Reads a signed-in message back and checks it is one this server issued for this site and has not expired. The signature itself is checked separately. */
export function checkChallenge(message: string, o: { domain: string; secret: string; now: number; purpose?: Purpose }): Checked {
  const purpose = o.purpose ?? "signin";
  const header = LINES[purpose].header.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
  const pattern = new RegExp(String.raw`^(\S+) ${header}\n([1-9A-HJ-NP-Za-km-z]{32,44})\n\n[^\n]*\n\nNonce: ([\w-]+)\.([\w-]{22})\nIssued At: [^\n]+\nExpires At: (\S+)$`);
  const m = pattern.exec(message);
  if (!m) return { ok: false, reason: "malformed" };
  const [, domain, address, random, given, expiresIso] = m;
  const expiresAt = Math.floor(Date.parse(expiresIso) / 1000);
  if (!Number.isFinite(expiresAt)) return { ok: false, reason: "malformed" };
  if (domain !== o.domain) return { ok: false, reason: "wrong-domain" };
  const want = tag(o.secret, purpose, domain, address, random, expiresAt);
  const a = Buffer.from(given);
  const b = Buffer.from(want);
  if (a.length !== b.length || !timingSafeEqual(a, b)) return { ok: false, reason: "not-ours" };
  if (expiresAt < o.now) return { ok: false, reason: "expired" };
  return { ok: true, address, nonce: `${random}.${given}`, expiresAt };
}
