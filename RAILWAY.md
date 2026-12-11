# The worker on Railway

The app stays on Vercel. A second copy of the same app runs on Railway and does the background work, because Vercel bills a function's CPU while it runs and does
not keep a server running between requests:

- copy trading (followed traders are looked at every two seconds, plus a live Hyperliquid fill feed),
- the wallet checks (price-driven rules alert with the app closed),
- the demo perps keeper (stops, take-profits, liquidations and funding on the devnet program).

On a server that stays running these start by themselves (`src/instrumentation.ts` starts `lib/server/scheduler.ts`). Nobody needs to visit the worker.

## Set it up

1. In Railway, create a service from this GitHub repo (branch `main`). `railway.json` gives it the build (`pnpm build`), the start (`pnpm start`) and a health check
   (`/api/version`). Railway sets `PORT`, which `next start` uses.
2. Give it the same environment as the Vercel project. It needs, at least:
   - `DATABASE_URL`: the **same** database as Vercel. Without it each copy keeps its own memory and the worker does work nobody sees.
   - `AGENT_KEY_SECRET` (opens the trading keys for live copies), `HELIUS_API_KEY` / `ALCHEMY_API_KEY` (wallet checks), `PAPER_RELAYER_SEED` and
     `PAPER_PRICE_SIGNER_SEED` (demo keeper), `VAPID_PUBLIC_KEY`, `VAPID_PRIVATE_KEY`, `VAPID_SUBJECT` (push), `NEXT_PUBLIC_SITE_URL` and `NEXT_PUBLIC_*` values
     (read at build time).
   - Do **not** set `JOBS_ON_WORKER` or `REPLAY_SCHEDULER=off` here.
3. Deploy, then check its logs: no "failed" lines from the scheduler, the copy loop or the demo keeper over a few minutes. It needs no public domain.
4. On Vercel, add `JOBS_ON_WORKER=1` and redeploy. `/api/cron/check` and `/api/cron/copy` then answer at once and do nothing.
5. Turn off the outside scheduler (cron-job.org or Vercel Cron) that calls those two routes. Step 4 already makes a cron left on harmless.

## Run only one worker

Run one replica. Two would both follow the same traders and could place the same copy twice.

## Webhooks

Incoming webhooks (Helius) stay pointed at the Vercel app; the worker does not need them.
