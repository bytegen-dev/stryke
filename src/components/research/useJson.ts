"use client";

import { useCallback, useEffect, useState } from "react";

/** What a research request came back as: the data, the server's own sentence when it said no (with its status), or still waiting. */
export type Loaded<T> = { state: "loading" } | { state: "ready"; data: T } | { state: "error"; status: number; message: string };

/** Reads a JSON route when `url` is given (and again when it changes or `reload` is called). A null `url` waits. */
export function useJson<T>(url: string | null): [Loaded<T>, () => void] {
  const [result, setResult] = useState<{ url: string; value: Loaded<T> } | null>(null);
  const [tick, setTick] = useState(0);
  useEffect(() => {
    if (!url) return;
    let alive = true;
    fetch(url, { cache: "no-store" })
      .then(async (r) => {
        const j = (await r.json().catch(() => null)) as (T & { error?: string }) | null;
        return r.ok && j ? ({ state: "ready", data: j } as const) : ({ state: "error", status: r.status, message: j?.error ?? "" } as const);
      })
      .catch(() => ({ state: "error", status: 0, message: "" }) as const)
      .then((value) => alive && setResult({ url: `${url}#${tick}`, value }));
    return () => {
      alive = false;
    };
  }, [url, tick]);
  const reload = useCallback(() => setTick((n) => n + 1), []);
  const current: Loaded<T> = url && result && result.url === `${url}#${tick}` ? result.value : { state: "loading" };
  return [current, reload];
}
