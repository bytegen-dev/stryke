import { createHash } from "node:crypto";

/** A one-way fingerprint of a value (such as an address), for keys that must not hold the value itself. */
export function hashSecret(value: string): string {
  return createHash("sha256").update(value).digest("hex");
}
