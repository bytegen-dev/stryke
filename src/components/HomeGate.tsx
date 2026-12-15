"use client";

import { useRouter } from "next/navigation";
import { useEffect } from "react";
import { ShellSkeleton } from "@/components/skeletons";
import { SignInScreen } from "@/components/SignInScreen";
import { useMe } from "@/components/useMe";

/**
 * The front door: the sign-in screen for a visitor, the summoning circle for someone already signed in.
 * `hasSession` is whether the browser sent a session cookie. While the app asks who is signed in, a visitor with no cookie gets the sign-in screen in the first HTML, so a refresh never flashes the dashboard.
 */
export function HomeGate({ hasSession = false }: { hasSession?: boolean }) {
  const me = useMe();
  const router = useRouter();
  useEffect(() => {
    if (me) router.replace("/home");
  }, [me, router]);
  if (me === null || (me === undefined && !hasSession)) return <SignInScreen />;
  return <ShellSkeleton wide home />;
}
