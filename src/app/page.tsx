import { cookies } from "next/headers";
import { HomeGate } from "@/components/HomeGate";
import { SESSION_COOKIE } from "@/lib/auth/session.ts";

export default async function Home() {
  // The same hint the app shell uses: a session cookie means "draw the dashboard while we confirm", and no cookie means the sign-in screen in the first HTML.
  const hasSession = (await cookies()).has(SESSION_COOKIE);
  return <HomeGate hasSession={hasSession} />;
}
