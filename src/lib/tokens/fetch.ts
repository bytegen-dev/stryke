/** One small place that asks the public token APIs for JSON: a time limit, and a short memory so a page opening twice does not ask twice. */

interface Entry {
  at: number;
  value: unknown;
}
const memory = (): Map<string, Entry> => {
  const g = globalThis as { __replayTokenCache?: Map<string, Entry> };
  return (g.__replayTokenCache ??= new Map());
};

export class UpstreamError extends Error {
  status: number;
  constructor(status: number) {
    super(`upstream answered ${status}`);
    this.status = status;
  }
}

/** GETs a URL as JSON, remembering the answer for `ttlMs`. Throws UpstreamError for a non-2xx answer and the fetch's own error when it cannot be reached. */
export async function cachedJson<T>(url: string, ttlMs: number, headers?: Record<string, string>): Promise<T> {
  const m = memory();
  const hit = m.get(url);
  if (hit && Date.now() - hit.at < ttlMs) return hit.value as T;
  const res = await fetch(url, { headers: { accept: "application/json", ...headers }, signal: AbortSignal.timeout(9_000) });
  if (!res.ok) throw new UpstreamError(res.status);
  const value = (await res.json()) as T;
  if (m.size > 300) m.clear(); // never grows without bound
  m.set(url, { at: Date.now(), value });
  return value;
}
