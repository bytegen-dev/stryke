"use client";

import { useEffect, useState } from "react";
import { SESSION_EVENT, type Me } from "@/components/ConnectButton";

/** Who is signed in: `undefined` while it is being asked, `null` when nobody is, or the account and its credits. It asks again whenever a sign-in or sign-out happens. */
export function useMe(): Me | null | undefined {
  const [me, setMe] = useState<Me | null | undefined>(undefined);
  useEffect(() => {
    let alive = true;
    async function load() {
      try {
        const res = await fetch("/api/auth/me", { cache: "no-store" });
        const j = (await res.json()) as { account: Me["account"] | null; credits?: number };
        if (alive) setMe(j.account ? { account: j.account, credits: j.credits ?? 0 } : null);
      } catch {
        if (alive) setMe(null);
      }
    }
    void load();
    window.addEventListener(SESSION_EVENT, load);
    return () => {
      alive = false;
      window.removeEventListener(SESSION_EVENT, load);
    };
  }, []);
  return me;
}
