/** True where the background work is left to a worker that stays running (JOBS_ON_WORKER=1, set on Vercel once the Railway worker is up): the cron routes then do nothing. */
export function jobsOnWorker(env: Record<string, string | undefined> = process.env): boolean {
  return env.JOBS_ON_WORKER === "1" || env.JOBS_ON_WORKER === "true";
}
