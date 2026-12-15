import { createTranslator } from "next-intl";
import { eventValues } from "../autopilot/report.ts";
import type { AutopilotEvent, AutopilotState } from "../autopilot/types.ts";
import { isLocale } from "@/i18n/locales.ts";
import { getStores } from "./stores.ts";

/** Says what a run did in the chat of the CoTrader that reports it. Never fails the run. */
export async function reportToChat(accountId: string, state: AutopilotState, events: AutopilotEvent[]): Promise<void> {
  if (!state.agentId || events.length === 0) return;
  try {
    const locale = isLocale(state.locale) ? state.locale : "en";
    const messages = (await import(`../../../messages/${locale}.json`)).default as Record<string, unknown>;
    const t = createTranslator({ locale, messages }) as unknown as (key: string, values?: Record<string, string | number>) => string;
    const at = Date.now();
    await getStores().agent.addMessages(
      accountId,
      state.agentId,
      events.map((e, i) => ({ role: "assistant" as const, looked: ["get_autopilot"], content: `${t("autopilot.chatPrefix")}: ${t(`autopilot.event.${e.code}`, eventValues(e, (s) => t(`autopilot.side_${s}`)))}`, at: at + i })),
    );
  } catch (e) {
    console.error("autopilot report not saved:", e instanceof Error ? e.message : e);
  }
}
