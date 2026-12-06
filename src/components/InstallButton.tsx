"use client";

import { Download } from "lucide-react";
import { useTranslations } from "next-intl";
import { useEffect, useState } from "react";

interface InstallPrompt extends Event {
  prompt(): Promise<void>;
}

/** "Install app": offered only where the browser says the page can be installed (Chrome, Edge and other Chromium browsers). Safari has no such prompt: on iPhone it is Share, then Add to Home Screen. */
export function InstallButton() {
  const cm = useTranslations("common");
  const [prompt, setPrompt] = useState<InstallPrompt | null>(null);
  useEffect(() => {
    const onPrompt = (e: Event) => {
      e.preventDefault(); // keep it, so the button can show it when the person asks
      setPrompt(e as InstallPrompt);
    };
    const onInstalled = () => setPrompt(null);
    window.addEventListener("beforeinstallprompt", onPrompt);
    window.addEventListener("appinstalled", onInstalled);
    return () => {
      window.removeEventListener("beforeinstallprompt", onPrompt);
      window.removeEventListener("appinstalled", onInstalled);
    };
  }, []);
  if (!prompt) return null;
  return (
    <button
      type="button"
      onClick={() => {
        void prompt.prompt();
        setPrompt(null);
      }}
      className="inline-flex w-fit items-center gap-1.5 whitespace-nowrap text-sm font-bold text-foreground underline underline-offset-4 hover:text-primary"
    >
      <Download className="size-4" aria-hidden /> {cm("installApp")}
    </button>
  );
}
