"use client";

import { useLogin, usePrivy } from "@privy-io/react-auth";
import { useCreateWallet, useSignMessage, useWallets } from "@privy-io/react-auth/solana";
import { useCallback, useEffect, useRef, useState } from "react";
import { SESSION_EVENT } from "@/components/ConnectButton";
import { PRIVY_START_EVENT, PRIVY_STATUS_EVENT, SIGNOUT_EVENT, type PrivyStatus } from "@/lib/privy/client.ts";

const PENDING_KEY = "replay:privy-pending";
/** Privy's own start-up has no deadline: a failed config load leaves it "not ready" for good. These give the person a reason and a way out instead of "Signing in" forever. */
const START_SECONDS = 15;
const TOTAL_SECONDS = 300;
const toBase64 = (bytes: Uint8Array) => btoa(String.fromCharCode(...bytes));
const say = (status: PrivyStatus) => window.dispatchEvent(new CustomEvent(PRIVY_STATUS_EVENT, { detail: status }));

async function json<T>(res: Response, fallback: string): Promise<T> {
  const j = (await res.json().catch(() => null)) as (T & { error?: unknown }) | null;
  if (!res.ok || !j) throw new Error(typeof j?.error === "string" ? j.error : fallback);
  return j;
}

/**
 * Signing in with email or Google through Privy, in Merrymen's order: Privy logs the person in; the login's embedded Solana wallet is found (and created if there is
 * none yet); the server issues a challenge for that wallet; the wallet signs it; and the server checks the Privy token and the signature together and starts the
 * session. It draws nothing. It acts only after the person asked (the sign-in menu sends PRIVY_START_EVENT), or when the page was left for Google's sign-in page
 * and has just come back, so a Privy login that is merely still there never signs anyone in on its own.
 *
 * Mounted inside PrivyProvider, and only when Privy is set up (see Providers).
 */
export function PrivyFlow() {
  const { ready, authenticated, user, getAccessToken, logout } = usePrivy();
  const { wallets, ready: walletsReady } = useWallets();
  const { createWallet } = useCreateWallet();
  const { signMessage } = useSignMessage();
  const [tick, setTick] = useState(0);
  const wanted = useRef(false);
  const running = useRef(false);
  const creating = useRef(false);
  const latest = useRef({ ready, authenticated, logout });
  useEffect(() => {
    latest.current = { ready, authenticated, logout };
  });
  const loginWhenReady = useRef(false);
  const timers = useRef<ReturnType<typeof setTimeout>[]>([]);
  const stopTimers = useCallback(() => {
    timers.current.forEach(clearTimeout);
    timers.current = [];
  }, []);

  const fail = useCallback(
    (message: string) => {
      stopTimers();
      loginWhenReady.current = false;
      wanted.current = false;
      running.current = false;
      creating.current = false;
      sessionStorage.removeItem(PENDING_KEY);
      say({ busy: false, error: message });
    },
    [stopTimers],
  );

  const { login } = useLogin({ onError: () => fail("Sign-in didn't finish. Try again.") });

  // The person asks to sign in (the menu), or asks to sign out (the account page).
  useEffect(() => {
    const onStart = () => {
      stopTimers();
      wanted.current = true;
      running.current = false;
      creating.current = false;
      sessionStorage.setItem(PENDING_KEY, "1");
      say({ busy: true });
      timers.current.push(setTimeout(() => fail("Sign-in took too long. Try again."), TOTAL_SECONDS * 1000));
      if (latest.current.authenticated) setTick((t) => t + 1);
      else if (latest.current.ready) login();
      else {
        // Privy has not finished starting: ask again the moment it has, and give up if it never does.
        loginWhenReady.current = true;
        timers.current.push(setTimeout(() => { if (!latest.current.ready) fail("Email and Google sign-in couldn't start. Check your connection, or connect a wallet instead."); }, START_SECONDS * 1000));
      }
    };
    const onSignOut = () => {
      stopTimers();
      loginWhenReady.current = false;
      wanted.current = false;
      sessionStorage.removeItem(PENDING_KEY);
      if (latest.current.authenticated) void latest.current.logout();
    };
    window.addEventListener(PRIVY_START_EVENT, onStart);
    window.addEventListener(SIGNOUT_EVENT, onSignOut);
    // Back from Google's sign-in page: carry on where it left off.
    if (sessionStorage.getItem(PENDING_KEY) === "1") wanted.current = true;
    return () => {
      window.removeEventListener(PRIVY_START_EVENT, onStart);
      window.removeEventListener(SIGNOUT_EVENT, onSignOut);
    };
  }, [login, fail, stopTimers]);

  // The person asked before Privy was ready: ask Privy to sign them in now.
  useEffect(() => {
    if (ready && loginWhenReady.current && !authenticated) {
      loginWhenReady.current = false;
      login();
    }
  }, [ready, authenticated, login]);

  useEffect(() => {
    if (!wanted.current || running.current || !ready || !authenticated || !user || !walletsReady) return;
    // The login's own embedded Solana wallet. A connected list can also hold external wallets, so it is matched to what this login owns.
    const owned = user.linkedAccounts.filter((a) => a.type === "wallet" && a.chainType === "solana" && (a.walletClientType === "privy" || a.walletClientType === "privy-v2"));
    const embedded = wallets.find((w) => owned.some((a) => a.type === "wallet" && a.address === w.address));
    if (!embedded) {
      // A restored login does not run wallet creation again, so make the first wallet now (never replacing one).
      if (owned.length === 0 && !creating.current) {
        creating.current = true;
        say({ busy: true });
        createWallet().then(() => setTick((t) => t + 1), () => fail("We couldn't create your wallet. Try again."));
      }
      return;
    }
    running.current = true;
    say({ busy: true });
    void (async () => {
      try {
        const token = await getAccessToken();
        if (!token) throw new Error("Your sign-in expired. Try again.");
        const { message } = await json<{ message: string }>(await fetch("/api/auth/challenge", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ address: embedded.address }) }), "Couldn't start the sign-in.");
        const { signature } = await signMessage({ wallet: embedded, message: new TextEncoder().encode(message), options: { uiOptions: { showWalletUIs: false } } });
        const provider = user.google ? "google" : user.email ? "email" : user.twitter ? "twitter" : user.linkedAccounts.some((a) => a.type === "passkey") ? "passkey" : "wallet";
        await json(await fetch("/api/auth/privy", { method: "POST", headers: { "content-type": "application/json", authorization: `Bearer ${token}` }, body: JSON.stringify({ message, signature: toBase64(signature), provider }) }), "Couldn't sign you in.");
        stopTimers();
        wanted.current = false;
        sessionStorage.removeItem(PENDING_KEY);
        say({ busy: false });
        window.dispatchEvent(new Event(SESSION_EVENT));
      } catch (e) {
        fail(e instanceof Error ? e.message : "Couldn't sign you in.");
      } finally {
        running.current = false;
      }
    })();
  }, [ready, authenticated, user, walletsReady, wallets, createWallet, getAccessToken, signMessage, tick, fail, stopTimers]);

  return null;
}
