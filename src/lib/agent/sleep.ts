import type { Agent } from "./profile.ts";
import type { AgentStore } from "./store.ts";

/**
 * A CoTrader in sleep mode does not answer, so it should not be the one the chat opens with. When the default has just been put to sleep and another CoTrader is
 * awake, the default moves to the first of those, and that one is returned so the person can be told. When none is awake it stays the default (it just is not shown
 * as one while it sleeps), and nothing is returned.
 */
export async function handOverDefault(store: AgentStore, accountId: string, saved: Agent): Promise<Agent | null> {
  if (!saved.asleep || !saved.isDefault) return null;
  const next = (await store.list(accountId)).find((a) => a.id !== saved.id && !a.asleep);
  if (!next || !(await store.setDefault(accountId, next.id))) return null;
  return { ...next, isDefault: true };
}
