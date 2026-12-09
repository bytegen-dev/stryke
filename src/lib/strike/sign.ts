import { createHash, createPrivateKey, createPublicKey, generateKeyPairSync, randomUUID, sign } from "node:crypto";

/**
 * Strike Finance signs every private request with an "API wallet": an Ed25519 key pair whose public half is registered on Strike. The key can trade but never withdraw.
 * The signed message is `METHOD:PATH:TIMESTAMP:NONCE:SHA256(body)` with the path including its query string.
 */

const PKCS8_PREFIX = Buffer.from("302e020100300506032b657004220420", "hex");

const privateKeyOf = (seedHex: string) => createPrivateKey({ key: Buffer.concat([PKCS8_PREFIX, Buffer.from(seedHex.slice(0, 64), "hex")]), format: "der", type: "pkcs8" });

/** The raw 32-byte public key, as 64 hex characters, for a private key given as a 64 character seed. */
export function publicKeyHex(seedHex: string): string {
  const der = createPublicKey(privateKeyOf(seedHex)).export({ format: "der", type: "spki" });
  return Buffer.from(der).subarray(-32).toString("hex");
}

/** A new API wallet: the seed (private) and the public key, both as hex. */
export function generateApiWallet(): { privateKey: string; publicKey: string } {
  const { privateKey } = generateKeyPairSync("ed25519");
  const der = privateKey.export({ format: "der", type: "pkcs8" });
  const seed = Buffer.from(der).subarray(-32).toString("hex");
  return { privateKey: seed, publicKey: publicKeyHex(seed) };
}

/** The four headers a private request needs. `body` is the exact JSON text that will be sent ("" for none). */
export function signRequest(seedHex: string, method: string, path: string, body = "", at: number = Math.floor(Date.now() / 1000), nonce: string = randomUUID()): Record<string, string> {
  const bodyHash = createHash("sha256").update(body).digest("hex");
  const message = `${method.toUpperCase()}:${path}:${at}:${nonce}:${bodyHash}`;
  return {
    "X-API-Wallet-Public-Key": publicKeyHex(seedHex),
    "X-API-Wallet-Signature": sign(null, Buffer.from(message), privateKeyOf(seedHex)).toString("hex"),
    "X-API-Wallet-Timestamp": String(at),
    "X-API-Wallet-Nonce": nonce,
  };
}
