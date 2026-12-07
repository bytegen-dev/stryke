/**
 * Cloudflare Turnstile, the "I am not a robot" check on the admin password. The page shows the widget (site key, public) and sends the token it gives with the password;
 * the server asks Cloudflare whether the token is good (secret key, private). Set TURNSTILE_SECRET_KEY and NEXT_PUBLIC_TURNSTILE_SITE_KEY. Cloudflare publishes test keys
 * for development: site key 1x00000000000000000000AA and secret key 1x0000000000000000000000000000000AA always pass.
 */
const VERIFY = "https://challenges.cloudflare.com/turnstile/v0/siteverify";

export const turnstileConfigured = (env: Record<string, string | undefined> = process.env): boolean => (env.TURNSTILE_SECRET_KEY ?? "").trim().length > 0;

/** Whether Cloudflare says `token` is a real, unused pass for this visitor. Any failure to ask is "no". */
export async function verifyTurnstile(token: unknown, ip: string | null, env: Record<string, string | undefined> = process.env, fetcher: typeof fetch = fetch): Promise<boolean> {
  const secret = (env.TURNSTILE_SECRET_KEY ?? "").trim();
  if (!secret || typeof token !== "string" || token.length === 0 || token.length > 2048) return false;
  try {
    const form = new URLSearchParams({ secret, response: token });
    if (ip) form.set("remoteip", ip);
    const res = await fetcher(VERIFY, { method: "POST", body: form, signal: AbortSignal.timeout(8000) });
    const j = (await res.json().catch(() => null)) as { success?: unknown } | null;
    return res.ok && j?.success === true;
  } catch {
    return false;
  }
}
