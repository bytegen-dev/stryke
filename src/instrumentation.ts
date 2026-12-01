/** Runs once when the server starts. In the Node runtime it starts the wallet scheduler (see lib/server/scheduler.ts). */
export async function register() {
  if (process.env.NEXT_RUNTIME === "nodejs") {
    const { startScheduler } = await import("./lib/server/scheduler.ts");
    startScheduler();
  }
}
