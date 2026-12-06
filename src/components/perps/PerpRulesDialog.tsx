"use client";

import { OctagonAlert, ShieldAlert, TrendingDown, TrendingUp } from "lucide-react";
import { useState } from "react";
import { Modal } from "@/components/kit/Modal";
import { setPerpAlerts, usePerpAlerts, type PerpScope } from "@/components/perps/perpAlertsStore";
import { PresetBar } from "@/components/rules/PresetBar";
import { FieldLine, Group, RuleCard, UnitField } from "@/components/WatchPanel";
import { Toggle } from "@/components/kit/kit";
import { DEFAULT_PERP_RULES, parsePerpRules, PERP_PRESETS, PERP_PRESETS_KEY, type PerpRules } from "@/lib/perps/rules.ts";
import { cn } from "@/lib/utils";

const valid = (v: string) => v.trim() !== "" && Number.isFinite(Number(v)) && Number(v) > 0;
const text = (n: number | undefined) => (n === undefined ? "" : String(n));
const STARTS = { loss: "30", profit: "50", liq: "10" };

/** The rules for perps as a form, with presets: a loss and a profit line (of the margin), how close to liquidation, and a reminder for a position with no stop loss. */
function PerpRulesForm({ scope, rules, onSaved }: { scope: PerpScope; rules: PerpRules; onSaved: () => void }) {
  const [vals, setVals] = useState({ loss: text(rules.lossPct), profit: text(rules.profitPct), liq: text(rules.liquidationPct) });
  const [on, setOn] = useState({ loss: rules.lossPct !== undefined, profit: rules.profitPct !== undefined, liq: rules.liquidationPct !== undefined, noStop: rules.noStop === true });
  const [dirty, setDirty] = useState(false);
  const [saved, setSaved] = useState(false);
  const touch = () => {
    setDirty(true);
    setSaved(false);
  };
  const toggle = (k: keyof typeof STARTS) => (next: boolean) => {
    setOn((x) => ({ ...x, [k]: next }));
    if (next && !valid(vals[k])) setVals((x) => ({ ...x, [k]: STARTS[k] }));
    touch();
  };
  const setVal = (k: keyof typeof STARTS) => (v: string) => {
    setVals((x) => ({ ...x, [k]: v }));
    touch();
  };
  const bad = (k: keyof typeof STARTS) => on[k] && !valid(vals[k]);
  const blocked = bad("loss") || bad("profit") || bad("liq") || (on.liq && Number(vals.liq) > 50);
  const build = (): PerpRules => parsePerpRules({ lossPct: on.loss ? Number(vals.loss) : undefined, profitPct: on.profit ? Number(vals.profit) : undefined, liquidationPct: on.liq ? Number(vals.liq) : undefined, noStop: on.noStop });
  const apply = (p: PerpRules) => {
    setOn({ loss: p.lossPct !== undefined, profit: p.profitPct !== undefined, liq: p.liquidationPct !== undefined, noStop: p.noStop === true });
    setVals((x) => ({ loss: p.lossPct !== undefined ? String(p.lossPct) : x.loss, profit: p.profitPct !== undefined ? String(p.profitPct) : x.profit, liq: p.liquidationPct !== undefined ? String(p.liquidationPct) : x.liq }));
    touch();
  };
  return (
    <form
      className="flex flex-col gap-4 pt-1 sm:gap-6"
      onSubmit={(e) => {
        e.preventDefault();
        if (blocked) return;
        setPerpAlerts(scope, { rules: build() });
        setDirty(false);
        setSaved(true);
        onSaved();
      }}
    >
      <Group title="Preset">
        <PresetBar kind="perps" storeKey={PERP_PRESETS_KEY} builtins={PERP_PRESETS} clean={parsePerpRules} current={build} onApply={apply} />
      </Group>
      <Group title="Alerts on each position">
        <div className="grid gap-3 sm:grid-cols-2">
          <RuleCard icon={TrendingDown} title="Loss alert" text="Tell me when a position is down this much of its margin." on={on.loss} onToggle={toggle("loss")} invalid={bad("loss")}>
            <FieldLine label="Down by">
              <UnitField label="Loss alert (% of margin)" value={vals.loss} onChange={setVal("loss")} unit="%" placeholder="30" disabled={!on.loss} />
            </FieldLine>
          </RuleCard>
          <RuleCard icon={TrendingUp} title="Profit alert" text="Tell me when a position is up this much of its margin." on={on.profit} onToggle={toggle("profit")} invalid={bad("profit")}>
            <FieldLine label="Up by">
              <UnitField label="Profit alert (% of margin)" value={vals.profit} onChange={setVal("profit")} unit="%" placeholder="50" disabled={!on.profit} />
            </FieldLine>
          </RuleCard>
          <RuleCard icon={OctagonAlert} title="Liquidation alert" text="Tell me when the price comes this close to where a position is liquidated." on={on.liq} onToggle={toggle("liq")} invalid={bad("liq")}>
            <FieldLine label="Within">
              <UnitField label="Liquidation alert (% of price)" value={vals.liq} onChange={setVal("liq")} unit="%" placeholder="10" disabled={!on.liq} />
            </FieldLine>
          </RuleCard>
          <RuleCard icon={ShieldAlert} title="No stop loss" text="Tell me once when a position is open with no stop loss." on={on.noStop} onToggle={(next) => { setOn((x) => ({ ...x, noStop: next })); touch(); }} />
        </div>
      </Group>
      <div className="flex items-center justify-between gap-4 border-t border-border pt-4">
        <span className={cn("text-sm", saved ? "text-primary" : blocked ? "text-destructive" : "text-muted-foreground")}>{saved ? "Saved" : blocked ? "Fix the numbers marked above" : dirty ? "You have unsaved changes" : "Nothing changed"}</span>
        <button type="submit" disabled={!dirty || blocked} className="cut-btn cut-btn-solid inline-flex h-10 items-center gap-2 px-6 text-sm font-bold disabled:opacity-50">
          Save rules
        </button>
      </div>
    </form>
  );
}

/**
 * The rules for the demo perps account, or for the live one: each its own dialog, its own switch and its own rules (presets are shared, so one made for the demo can be used
 * live). The switch is off until the person turns it on. The rules are checked in this browser while the app is open.
 */
export function PerpRulesDialog({ scope, open, onClose }: { scope: PerpScope; open: boolean; onClose: () => void }) {
  const { on, rules } = usePerpAlerts(scope);
  const live = scope === "live";
  return (
    <Modal open={open} onClose={onClose} title={live ? "Live perps rules" : "Demo perps rules"} className="sm:max-w-2xl">
      <p className="text-sm leading-relaxed text-muted-foreground">
        {live ? "These watch your real Hyperliquid positions, in the money you put in as margin. They tell you when one meets a rule, once, and never close anything for you." : "These watch your demo perps positions. They tell you when one meets a rule, once, and never close anything for you."}
      </p>
      <div className="flex items-center justify-between gap-4 border border-border bg-secondary px-4 py-3">
        <div className="flex flex-col gap-0.5">
          <span className="text-sm font-bold">Alerts {on ? "on" : "off"}</span>
          <span className="text-xs text-muted-foreground">Checked while the app is open.</span>
        </div>
        <Toggle on={on} onChange={(next) => setPerpAlerts(scope, { on: next, ...(next && Object.keys(rules).length === 0 ? { rules: DEFAULT_PERP_RULES } : {}) })} label={`${live ? "Live" : "Demo"} perps alerts ${on ? "on" : "off"}`} />
      </div>
      <PerpRulesForm scope={scope} rules={rules} onSaved={() => {}} />
    </Modal>
  );
}
