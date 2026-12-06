"use client";

import { BellRing, X } from "lucide-react";
import { useState } from "react";
import { Toggle } from "@/components/kit/kit";
import { Modal } from "@/components/kit/Modal";
import { RulesEditor } from "@/components/WatchPanel";
import { PerpRulesDialog } from "@/components/perps/PerpRulesDialog";
import { setPerpAlerts, usePerpAlerts } from "@/components/perps/perpAlertsStore";
import { setDemoAlerts, useDemoAlerts } from "@/components/paper/demoAlertsStore";

/** Rules for the demo account, in a dialog: the same form as a watched wallet's, without the limits for the day and the deposit alert, which a demo account has no use for. */
export function DemoRulesDialog({ open, onClose }: { open: boolean; onClose: () => void }) {
  const { rules } = useDemoAlerts();
  return (
    <Modal open={open} onClose={onClose} title="Demo spot rules" className="sm:max-w-2xl">
      <p className="text-sm leading-relaxed text-muted-foreground">These work like the rules on a watched wallet, in demo dollars. They tell you when a demo position meets one, once, and never sell for you.</p>
      <RulesEditor rules={rules} unit="USD" daily={false} deposit={false} save={async (next) => setDemoAlerts({ rules: next })} />
    </Modal>
  );
}

/**
 * Above the Demo screen: the switch for alerts and rules on the tab that is open, spot or perps (each has its own rules), off until the person turns it on. The cross closes
 * the banner; the same switches stay on the Settings screen, and the banner is brought back from there.
 */
export function DemoAlertsBanner({ tab }: { tab: "spot" | "perps" }) {
  const spot = useDemoAlerts();
  const perps = usePerpAlerts("demo");
  const [editing, setEditing] = useState(false);
  if (spot.hidden) return null;
  const isPerps = tab === "perps";
  const on = isPerps ? perps.on : spot.on;
  return (
    <div className="flex items-start gap-3 border border-border bg-secondary p-3 sm:items-center">
      <div className="grid size-9 shrink-0 place-items-center border border-border text-primary">
        <BellRing className="size-4" strokeWidth={1.75} aria-hidden />
      </div>
      <div className="flex min-w-0 flex-1 flex-col gap-0.5">
        <span className="text-sm font-bold">{isPerps ? "Alerts and rules for demo perps" : "Alerts and rules for demo spot"}</span>
        <span className="text-pretty text-xs text-muted-foreground">
          {on ? "You are told when a demo position meets a rule, while the app is open." : isPerps ? "Get told when a demo perp loses or gains a set share of its margin, or nears liquidation." : "Get told when a demo position hits a stop, a profit level or gives back its gain."}{" "}
          <button type="button" onClick={() => setEditing(true)} className="whitespace-nowrap underline underline-offset-4 hover:text-foreground">
            Edit the rules
          </button>
        </span>
      </div>
      <Toggle on={on} onChange={(next) => (isPerps ? setPerpAlerts("demo", { on: next }) : setDemoAlerts({ on: next }))} label={`Demo ${isPerps ? "perps" : "spot"} alerts ${on ? "on" : "off"}`} className="mt-1 sm:mt-0" />
      <button type="button" aria-label="Hide this banner" onClick={() => setDemoAlerts({ hidden: true })} className="grid size-8 shrink-0 place-items-center text-muted-foreground transition-colors hover:text-foreground">
        <X className="size-4" aria-hidden />
      </button>
      {isPerps ? <PerpRulesDialog scope="demo" open={editing} onClose={() => setEditing(false)} /> : <DemoRulesDialog open={editing} onClose={() => setEditing(false)} />}
    </div>
  );
}
