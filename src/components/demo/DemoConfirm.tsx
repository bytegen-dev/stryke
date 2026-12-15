"use client";

import { useTranslations } from "next-intl";
import { useEffect, useState } from "react";
import { ASK_DEMO, setDemo } from "@/components/demo/demoMode";
import { Modal } from "@/components/kit/Modal";

/** Asks before Demo is turned on or off, wherever that was pressed (see `askDemo`). Closing it changes nothing. */
export function DemoConfirm() {
  const t = useTranslations("guest");
  const [open, setOpen] = useState(false);
  // Kept after closing, so the words do not change while the dialog fades out.
  const [on, setOn] = useState(false);
  useEffect(() => {
    const ask = (e: Event) => {
      setOn((e as CustomEvent<boolean>).detail);
      setOpen(true);
    };
    window.addEventListener(ASK_DEMO, ask);
    return () => window.removeEventListener(ASK_DEMO, ask);
  }, []);
  return (
    <Modal open={open} onClose={() => setOpen(false)} title={t(on ? "confirmDemoTitle" : "confirmLiveTitle")} className="sm:max-w-md">
      <p className="text-sm leading-relaxed text-muted-foreground text-pretty">{t(on ? "confirmDemoText" : "confirmLiveText")}</p>
      <div className="flex justify-end pt-1 sm:justify-start">
        <button type="button" onClick={() => { setOpen(false); setDemo(on); }} className="cut-btn cut-btn-solid inline-flex h-11 items-center px-6 text-sm font-bold">
          {t(on ? "enter" : "switch")}
        </button>
      </div>
    </Modal>
  );
}
