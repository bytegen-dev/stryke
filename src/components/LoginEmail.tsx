"use client";

import { usePrivy } from "@privy-io/react-auth";

/**
 * The email address of an email or Google login, as " (name@example.com)", to follow how they signed in. Privy is the only one that knows it: the app does not keep it. Draws
 * nothing until Privy has said, or when there is none. Mounted only inside PrivyProvider.
 */
export function LoginEmail() {
  const { user } = usePrivy();
  const email = user?.email?.address ?? user?.google?.email ?? null;
  return email ? <span className="font-normal text-muted-foreground"> ({email})</span> : null;
}
