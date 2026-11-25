"use client";

import { useRouter } from "next/navigation";
import { useEffect } from "react";
import { ShellSkeleton } from "@/components/skeletons";
import { SignInScreen } from "@/components/SignInScreen";
import { useMe } from "@/components/useMe";

/** The front door: the sign-in screen for a visitor, the overview for someone already signed in. */
export function HomeGate() {
  const me = useMe();
  const router = useRouter();
  useEffect(() => {
    if (me) router.replace("/dashboard");
  }, [me, router]);
  if (me === null) return <SignInScreen />;
  return <ShellSkeleton />;
}
