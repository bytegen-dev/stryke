"use client";

import { Bot, Search, Settings } from "lucide-react";
import Link from "next/link";
import { useTranslations } from "next-intl";
import { useState, type ReactNode } from "react";
import { Section } from "@/components/kit/kit";
import { Tabs } from "@/components/kit/Tabs";
import { useDemoMode } from "@/components/demo/demoMode";
import { DemoAlertsBanner } from "@/components/paper/DemoAlertsBanner";
import { PaperGuide } from "@/components/paper/PaperGuide";
import { PaperPanel } from "@/components/paper/PaperPanel";
import { PaperSearchButton } from "@/components/paper/PaperSearchButton";
import { PerpsSettingsDialog } from "@/components/perps/PerpsSettingsDialog";
import { PerpsPanel } from "@/components/perps/PerpsPanel";
import { PredictGuide } from "@/components/predict/PredictGuide";
import { PredictPractice } from "@/components/predict/PredictPractice";
import { PageHeader } from "@/components/shell/PageHeader";

/** A screen that has a demo counterpart: the demo one while demo mode is on, the live one otherwise. */
export function InDemo({ demo, children }: { demo: ReactNode; children: ReactNode }) {
  const on = useDemoMode();
  return on === null ? null : on ? demo : children;
}

function Spot() {
  return (
    <>
      <DemoAlertsBanner tab="spot" />
      <PaperSearchButton className="w-full sm:max-w-md" />
      <PaperPanel />
    </>
  );
}

function Perps() {
  const t = useTranslations("perps");
  const [searching, setSearching] = useState(false);
  const [settingsOpen, setSettingsOpen] = useState(false);
  return (
    <>
      <DemoAlertsBanner tab="perps" />
      <div className="flex items-center justify-between gap-3">
  <button type="button" onClick={() => setSearching(true)} className="cut-card pulse-hover inline-flex h-11 min-w-0 flex-1 items-center gap-2 px-5 text-sm text-muted-foreground transition-colors [--cut:11px] hover:text-foreground sm:max-w-md">
        <Search className="size-4 shrink-0" aria-hidden /> <span className="truncate">{t("searchBoth")}</span>
      </button>
        <button type="button" onClick={() => setSettingsOpen(true)} aria-label={t("settingsOpen")} className="group inline-flex h-10 shrink-0 items-center gap-2 border border-border px-3 text-sm font-bold transition-colors hover:border-primary/50">
          <Settings className="size-4 transition-transform duration-300 group-hover:rotate-90" aria-hidden /> <span className="hidden sm:inline">{t("options")}</span>
        </button>
      </div>
      <PerpsPanel searching={searching} setSearching={setSearching} />
      <PerpsSettingsDialog open={settingsOpen} onClose={() => setSettingsOpen(false)} mode="demo" />
    </>
  );
}

function Screen({ title, intro, guide, children }: { title: string; intro: string; guide?: () => void; children: ReactNode }) {
  return (
    <div className="flex flex-col gap-8">
      <PageHeader title={title} guide={guide}>{intro}</PageHeader>
      <div className="flex flex-col gap-6">{children}</div>
    </div>
  );
}

export function DemoOverview() {
  const nav = useTranslations("nav");
  const t = useTranslations("guest");
  const p = useTranslations("pages");
  const [tab, setTab] = useState<"spot" | "perps">("spot");
  const [guiding, setGuiding] = useState(false);
  return (
    <Screen title={nav("overview")} intro={p("demoIntro")} guide={() => setGuiding(true)}>
      <Tabs label={p("spotOrPerps")} value={tab} onChange={setTab} tabs={[{ id: "spot", label: p("spot") }, { id: "perps", label: nav("perps") }]} />
      {tab === "spot" ? <Spot /> : <Perps />}
      <Section title={nav("agents")} icon={Bot} action={<Link href="/agents" className="text-sm font-bold text-primary underline-offset-4 hover:underline">{t("manage")}</Link>}>
        <p className="px-4 py-3 text-sm text-muted-foreground">{t("agentsNote")}</p>
      </Section>
      <PaperGuide open={guiding} setOpen={setGuiding} />
    </Screen>
  );
}

export function DemoWallets() {
  const nav = useTranslations("nav");
  const t = useTranslations("guest");
  return (
    <Screen title={nav("wallets")} intro={t("walletsIntro")}>
      <Spot />
    </Screen>
  );
}

export function DemoPerps() {
  const nav = useTranslations("nav");
  const t = useTranslations("guest");
  return (
    <Screen title={nav("perps")} intro={t("perpsIntro")}>
      <Perps />
    </Screen>
  );
}

export function DemoPredict() {
  const nav = useTranslations("nav");
  const t = useTranslations("guest");
  const [guiding, setGuiding] = useState(false);
  return (
    <Screen title={nav("predict")} intro={t("predictIntro")} guide={() => setGuiding(true)}>
      <PredictPractice />
      <PredictGuide open={guiding} setOpen={setGuiding} auto />
    </Screen>
  );
}
