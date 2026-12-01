import { mkdirSync, renameSync, existsSync } from "node:fs";
import { dirname } from "node:path";
import type { Query, Row } from "./query.ts";

/**
 * A real Postgres for local development, kept in a folder (PGlite), so accounts, watched wallets, alerts and notification subscriptions survive a restart of the dev
 * server. It speaks the same `Query` shape as Neon, so the SQL that runs here is the SQL that runs in production. It is used only when there is no DATABASE_URL and the
 * server is `next dev`; a deployed app uses Neon and the tests use memory or their own in-memory engine. One folder can be opened by one process at a time, so this is for the one dev server, built once on `globalThis`.
 */
export function localQuery(dir = process.env.LOCAL_DB_DIR ?? ".data/postgres"): Query | null {
  // Only the dev server (`next dev` sets NODE_ENV to "development"): never a deployed app, and never the tests, which must not touch the developer's data.
  if (process.env.NODE_ENV !== "development") return null;
  const g = globalThis as { __replayLocalDb?: Promise<{ query: (t: string, p: unknown[]) => Promise<{ rows: unknown[] }> }> };
  const open = () => {
    if (!g.__replayLocalDb) {
      mkdirSync(dirname(dir), { recursive: true }); // PGlite makes the folder itself but not the ones above it
      g.__replayLocalDb = import("@electric-sql/pglite").then(async ({ PGlite }) => {
        try {
          const db = new PGlite(dir);
          await db.waitReady;
          return db;
        } catch (e) {
          // A folder that will not open (the dev server was killed in the middle of a write) is set aside, not deleted, and a fresh one is made: development goes on.
          if (!existsSync(dir)) throw e;
          const aside = `${dir}.broken-${Date.now()}`;
          renameSync(dir, aside);
          console.warn(`local database: ${dir} could not be opened, so it was moved to ${aside} and a new one started`);
          const db = new PGlite(dir);
          await db.waitReady;
          return db;
        }
      });
      g.__replayLocalDb.catch(() => (g.__replayLocalDb = undefined)); // a failed open is tried again next time, not remembered
      // Stopping the dev server in the middle of a write is what damages the folder, so on a normal stop the database is closed first, which finishes the write.
      let closing = false;
      const closeThenExit = (signal: NodeJS.Signals) => {
        if (closing) return;
        closing = true;
        const done = () => process.exit(signal === "SIGINT" ? 130 : 143);
        const timer = setTimeout(done, 3000); // never hang the stop
        void g.__replayLocalDb?.then((db) => (db as unknown as { close?: () => Promise<void> }).close?.()).catch(() => undefined).finally(() => {
          clearTimeout(timer);
          done();
        });
      };
      process.once("SIGINT", closeThenExit);
      process.once("SIGTERM", closeThenExit);
    }
    return g.__replayLocalDb;
  };
  return async (text, params = []) => (await (await open()).query(text, params)).rows as Row[];
}
