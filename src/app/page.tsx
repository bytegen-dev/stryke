import { cookies } from "next/headers";
import { HomeGate } from "@/components/HomeGate";
import { SESSION_COOKIE } from "@/lib/auth/session.ts";
import { hasLiveSession } from "@/lib/server/auth.ts";

export default async function Home() {
  // The same hint the app shell uses: a session cookie that still holds means "draw the dashboard while we confirm", and anything else means the sign-in screen in the first HTML.
  const hasSession = hasLiveSession((await cookies()).get(SESSION_COOKIE)?.value);
  return <HomeGate hasSession={hasSession} />;
}
