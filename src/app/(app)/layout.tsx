import type { Metadata } from "next";
import { cookies } from "next/headers";
import { AppShell } from "@/components/shell/AppShell";
import { SESSION_COOKIE } from "@/lib/auth/session.ts";

// The signed-in screens are not for search engines; only the sign-in page at / is.
export const metadata: Metadata = { robots: { index: false, follow: false } };

export default async function AppLayout({ children }: { children: React.ReactNode }) {
  // Whether there is a session cookie at all, as a hint for what to draw while the app finds out who is signed in. It is not trusted: the server still checks the session.
  const hasSession = (await cookies()).has(SESSION_COOKIE);
  return <AppShell hasSession={hasSession}>{children}</AppShell>;
}
