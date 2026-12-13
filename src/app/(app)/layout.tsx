import type { Metadata } from "next";
import { cookies } from "next/headers";
import { AppShell } from "@/components/shell/AppShell";
import { SESSION_COOKIE } from "@/lib/auth/session.ts";
import { hasLiveSession } from "@/lib/server/auth.ts";

// The signed-in screens are not for search engines; only the sign-in page at / is.
export const metadata: Metadata = { robots: { index: false, follow: false } };

export default async function AppLayout({ children }: { children: React.ReactNode }) {
  // Whether the session cookie still holds, as a hint for what to draw while the app finds out who is signed in. The API checks the session again for itself.
  const hasSession = hasLiveSession((await cookies()).get(SESSION_COOKIE)?.value);
  return <AppShell hasSession={hasSession}>{children}</AppShell>;
}
