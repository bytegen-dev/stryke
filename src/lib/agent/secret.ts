import { createCipheriv, createDecipheriv, createHash, randomBytes } from "node:crypto";

/**
 * Keeps a person's own provider key unreadable in the database: AES-256-GCM with a key made from `AGENT_KEY_SECRET`. A copy of the database alone shows nothing
 * useful, and a changed or cut-off value fails to open (it is authenticated), so it is never used as a wrong key.
 */

const keyOf = (secret: string) => createHash("sha256").update(secret).digest();

/** The secret from the environment, or null when there is none or it is too short to be one (keys then cannot be kept, and the feature is off). */
export function secretFromEnv(env: Record<string, string | undefined> = process.env): string | null {
  const s = env.AGENT_KEY_SECRET?.trim();
  return s && s.length >= 24 ? s : null;
}

/** `v1.<iv>.<tag>.<text>`, each part base64url. */
export function seal(plain: string, secret: string): string {
  const iv = randomBytes(12);
  const cipher = createCipheriv("aes-256-gcm", keyOf(secret), iv);
  const text = Buffer.concat([cipher.update(plain, "utf8"), cipher.final()]);
  return ["v1", iv.toString("base64url"), cipher.getAuthTag().toString("base64url"), text.toString("base64url")].join(".");
}

/** The text back, or null when it was not sealed with this secret or has been changed. */
export function open(sealed: string, secret: string): string | null {
  try {
    const [v, iv, tag, text] = sealed.split(".");
    if (v !== "v1" || !iv || !tag || !text) return null;
    const decipher = createDecipheriv("aes-256-gcm", keyOf(secret), Buffer.from(iv, "base64url"));
    decipher.setAuthTag(Buffer.from(tag, "base64url"));
    return Buffer.concat([decipher.update(Buffer.from(text, "base64url")), decipher.final()]).toString("utf8");
  } catch {
    return null;
  }
}
