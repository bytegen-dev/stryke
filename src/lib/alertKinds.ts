import { ArrowDownRight, ArrowDownToLine, Eye, OctagonAlert, Scissors, ShieldAlert, Target, TrendingDown, UserMinus, type LucideIcon } from "lucide-react";
import type { AlertKind } from "./cotrader/rules.ts";

/** How each kind of alert is shown: its picture, its name and its colour. */
export const ALERT_KINDS: Record<AlertKind, { Icon: LucideIcon; label: string; tone: "good" | "bad" | "warn" | "muted" }> = {
  opened: { Icon: Eye, label: "New position", tone: "muted" },
  stop: { Icon: TrendingDown, label: "Stop alert", tone: "bad" },
  trim: { Icon: Scissors, label: "Trim level", tone: "good" },
  "give-back": { Icon: ArrowDownRight, label: "Gave back profit", tone: "warn" },
  "daily-target": { Icon: Target, label: "Daily target", tone: "good" },
  "daily-loss": { Icon: ShieldAlert, label: "Daily loss limit", tone: "bad" },
  deposit: { Icon: ArrowDownToLine, label: "Deposit", tone: "good" },
  "holder-sell": { Icon: UserMinus, label: "Top holder sold", tone: "warn" },
  liquidation: { Icon: OctagonAlert, label: "Near liquidation", tone: "bad" },
};
