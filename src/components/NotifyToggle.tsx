"use client";

import { Bell, BellOff } from "lucide-react";
import { useEffect, useState } from "react";

type State = "checking" | "hidden" | "unsupported" | "needs-install" | "denied" | "off" | "on";

/** The browser wants the server's public key as bytes. */
function keyBytes(base64url: string): Uint8Array<ArrayBuffer> {
  const padded = base64url.replace(/-/g, "+").replace(/_/g, "/") + "=".repeat((4 - (base64url.length % 4)) % 4);
  const raw = atob(padded);
  return Uint8Array.from(raw, (c) => c.charCodeAt(0));
}

const post = (url: string, body?: unknown) => fetch(url, { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify(body ?? {}) });

/**
 * Turning push notifications on and off for this browser. They reach the person with the app closed. On an iPhone they only work once the page has been added to
 * the Home Screen, so it says so there. Nothing is shown when the server has no push keys (it is not set up), and nothing is subscribed without the person's say-so.
 */
export function NotifyToggle() {
  const [state, setState] = useState<State>("checking");
  const [busy, setBusy] = useState(false);
  const [note, setNote] = useState<string | null>(null);

  useEffect(() => {
    let alive = true;
    void (async () => {
      let next: State;
      if (!("serviceWorker" in navigator) || !("PushManager" in window) || typeof Notification === "undefined") {
        // An iPhone only offers push to an app added to the Home Screen.
        const ios = /iPad|iPhone|iPod/.test(navigator.userAgent);
        const standalone = (navigator as unknown as { standalone?: boolean }).standalone === true;
        next = ios && !standalone ? "needs-install" : "unsupported";
      } else if (Notification.permission === "denied") next = "denied";
      else {
        const key = await fetch("/api/push/key").catch(() => null);
        if (!key || !key.ok) next = "hidden";
        else {
          const reg = await navigator.serviceWorker.ready;
          next = (await reg.pushManager.getSubscription()) && Notification.permission === "granted" ? "on" : "off";
        }
      }
      if (alive) setState(next);
    })();
    return () => {
      alive = false;
    };
  }, []);

  async function turnOn() {
    setBusy(true);
    setNote(null);
    try {
      if ((await Notification.requestPermission()) !== "granted") {
        setState(Notification.permission === "denied" ? "denied" : "off");
        return;
      }
      const { publicKey } = (await (await fetch("/api/push/key")).json()) as { publicKey: string };
      const reg = await navigator.serviceWorker.ready;
      const sub = await reg.pushManager.subscribe({ userVisibleOnly: true, applicationServerKey: keyBytes(publicKey) });
      const res = await post("/api/push/subscribe", { subscription: sub.toJSON() });
      if (!res.ok) throw new Error("save");
      setState("on");
    } catch {
      setNote("Couldn't turn notifications on. Try again.");
    } finally {
      setBusy(false);
    }
  }

  async function turnOff() {
    setBusy(true);
    setNote(null);
    try {
      const sub = await (await navigator.serviceWorker.ready).pushManager.getSubscription();
      if (sub) {
        await post("/api/push/unsubscribe", { endpoint: sub.endpoint });
        await sub.unsubscribe();
      }
      setState("off");
    } finally {
      setBusy(false);
    }
  }

  async function test() {
    setBusy(true);
    setNote(null);
    try {
      const res = await post("/api/push/test");
      setNote(res.ok ? "Sent. It should arrive in a moment." : res.status === 429 ? "Too many tests. Try again in a few minutes." : "Couldn't send the test.");
    } finally {
      setBusy(false);
    }
  }

  if (state === "checking" || state === "hidden") return null;
  const link = "inline-flex items-center gap-1.5 text-sm font-bold text-foreground underline underline-offset-4 hover:text-primary disabled:opacity-60";
  return (
    <div className="flex flex-col items-end gap-1 text-right">
      {state === "off" && (
        <button type="button" onClick={() => void turnOn()} disabled={busy} className={link}>
          <Bell className="size-4" aria-hidden /> Turn on notifications
        </button>
      )}
      {state === "on" && (
        <div className="flex flex-wrap items-center justify-end gap-x-4 gap-y-1">
          <span className="text-xs text-muted-foreground">Notifications are on</span>
          <button type="button" onClick={() => void test()} disabled={busy} className={link}>
            Send a test
          </button>
          <button type="button" onClick={() => void turnOff()} disabled={busy} className="inline-flex items-center gap-1.5 text-sm text-muted-foreground underline underline-offset-4 hover:text-foreground disabled:opacity-60">
            <BellOff className="size-4" aria-hidden /> Turn off
          </button>
        </div>
      )}
      {state === "denied" && <span className="max-w-xs text-xs text-muted-foreground">Notifications are blocked for this site. Allow them in your browser&rsquo;s settings to turn them on.</span>}
      {state === "needs-install" && <span className="max-w-xs text-xs text-muted-foreground">On iPhone, add this page to your Home Screen first (Share, then Add to Home Screen), then open it from there to turn notifications on.</span>}
      {state === "unsupported" && <span className="max-w-xs text-xs text-muted-foreground">This browser can&rsquo;t show notifications.</span>}
      {note && (
        <span role="status" className="max-w-xs text-xs text-muted-foreground">
          {note}
        </span>
      )}
    </div>
  );
}
