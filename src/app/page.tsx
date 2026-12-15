import { cookies } from "next/headers";
import { preload } from "react-dom";
import { HomeGate } from "@/components/HomeGate";
import { SESSION_COOKIE } from "@/lib/auth/session.ts";
import { hasLiveSession } from "@/lib/server/auth.ts";

export default async function Home() {
  // The same hint the app shell uses: a session cookie that still holds means "draw the dashboard while we confirm", and anything else means the sign-in screen in the first HTML.
  const hasSession = hasLiveSession((await cookies()).get(SESSION_COOKIE)?.value);
  // The sign-in picture is fetched with the page, not after its stylesheet, so it doesn't pop in late. Mint's, the default; another accent's still loads as before.
  if (!hasSession) preload("/signin/mint.jpg", { as: "image", media: "(prefers-color-scheme: dark)" });
  return <HomeGate hasSession={hasSession} />;
}
