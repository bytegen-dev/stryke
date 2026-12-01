/**
 * IS PRIVY LOGIN ON, IN THE BROWSER'S OPINION? One answer, two readers: the provider (which decides whether to mount Privy at all) and the sign-in menu (which decides
 * whether to offer "Email or Google"). If they ever disagreed, a button would render and call a Privy hook with no provider above it, and throw.
 *
 * The id's FORMAT is checked, not just that it is set: Privy's provider throws at construction on a malformed id, and a mistyped environment variable should leave the
 * app working with the wallet sign-in, not break every page. Client-safe: NEXT_PUBLIC_ values are inlined into the browser bundle, and an app id is public by design.
 * The app SECRET is read only on the server (lib/privy/server.ts).
 */
export const PRIVY_APP_ID = (process.env.NEXT_PUBLIC_PRIVY_APP_ID ?? "").trim();

/** Privy app ids are lowercase letters and digits, about 25 long. Loose on purpose: this catches "unset", "changeme" and a pasted URL, not Privy's own id scheme. */
export const privyEnabled = (): boolean => /^[a-z0-9]{18,40}$/.test(PRIVY_APP_ID);

/** Messages between the sign-in menu and the Privy flow, which live far apart in the page. */
export const PRIVY_START_EVENT = "replay:privy-start";
export const PRIVY_STATUS_EVENT = "replay:privy-status";
/** Sent when someone signs out of the app, so a Privy login is ended too and does not sign them straight back in. */
export const SIGNOUT_EVENT = "replay:signout";

export interface PrivyStatus {
  busy: boolean;
  error?: string;
}
