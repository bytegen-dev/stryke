"use client";

import { Bell, BellRing, Bot, MessagesSquare, ScanSearch, Send, X } from "lucide-react";
import Link from "next/link";
import { useEffect, useRef } from "react";

/** What the co-trader is made of, and which parts can be used today. */
export const PARTS = [
  { Icon: BellRing, title: "Wallet alerts", text: "Connect a wallet. It notices each trade, follows the position, and tells you when one of your own targets or limits is met.", href: "/watch" },
  { Icon: ScanSearch, title: "Call scorecard", text: "Upload a Telegram chat and see how every coin called in it turned out, who calls well, and which exit rule worked.", href: "/calls" },
  { Icon: Bell, title: "Holder watch", text: "Tells you when the biggest holders of a coin you hold start selling." },
  { Icon: MessagesSquare, title: "Ask it", text: "Text commands in the app: how are my positions, what is my target for today." },
  { Icon: Send, title: "Telegram bot", text: "The same alerts and commands, in a bot you connect from the app." },
  { Icon: Bot, title: "Auto mode", text: "Let an agent trade for you inside limits you sign, through Merrymen." },
];

const KEY = "replay:welcomed";

/** The first-run dialog: what the app is and what works today. It opens once for a new visitor, and again whenever `open` is raised from the sidebar. */
export function WelcomeDialog({ open, onClose, onAutoOpen }: { open: boolean; onClose: () => void; onAutoOpen: () => void }) {
  const ref = useRef<HTMLDialogElement>(null);

  useEffect(() => {
    try {
      if (!localStorage.getItem(KEY)) onAutoOpen();
    } catch {
      /* storage blocked: the sidebar still opens it */
    }
  }, [onAutoOpen]);

  useEffect(() => {
    const d = ref.current;
    if (!d) return;
    if (open && !d.open) d.showModal();
    if (!open && d.open) d.close();
  }, [open]);

  function close() {
    try {
      localStorage.setItem(KEY, "1");
    } catch {
      /* not remembered */
    }
    onClose();
  }

  return (
    <dialog
      ref={ref}
      onClose={close}
      onClick={(e) => e.target === ref.current && close()}
      aria-labelledby="welcome-title"
      className="m-auto max-h-[90dvh] w-[min(42rem,calc(100vw-2rem))] overflow-y-auto border border-border bg-popover p-0 text-foreground backdrop:bg-black/70 backdrop:backdrop-blur-sm"
    >
      <div className="flex flex-col gap-6 p-5 sm:p-7">
        <div className="flex items-start justify-between gap-4">
          <div className="flex flex-col gap-2">
            <span className="w-fit border border-primary/50 px-2 py-0.5 text-xs font-bold text-primary">In development</span>
            <h2 id="welcome-title" className="font-heading text-3xl font-medium tracking-tight">Your co-trader</h2>
            <p className="text-sm leading-relaxed text-muted-foreground">You can&rsquo;t change the past. You can learn from it. A co-trader that trades with you, not just for you.</p>
          </div>
          <button type="button" onClick={close} aria-label="Close" className="-mr-1 -mt-1 grid size-9 shrink-0 place-items-center text-muted-foreground hover:text-foreground">
            <X className="size-5" aria-hidden />
          </button>
        </div>
        <ul className="grid gap-3 sm:grid-cols-2">
          {PARTS.map(({ Icon, title, text, href }) => (
            <li key={title} className="flex flex-col gap-1.5 border border-border bg-secondary p-4">
              <div className="flex items-center gap-2">
                <Icon className="size-5 shrink-0 text-primary" strokeWidth={1.5} aria-hidden />
                <h3 className="text-sm font-bold">{title}</h3>
                {!href && <span className="ml-auto text-xs text-muted-foreground">Coming soon</span>}
              </div>
              <p className="text-xs leading-relaxed text-muted-foreground">{text}</p>
              {href && (
                <Link href={href} onClick={close} className="mt-1 w-fit text-xs font-bold text-primary underline-offset-4 hover:underline">
                  Open
                </Link>
              )}
            </li>
          ))}
        </ul>
        <div className="flex justify-end">
          <button type="button" onClick={close} className="cut-btn cut-btn-solid inline-flex h-10 items-center px-6 text-sm font-bold">
            Get started
          </button>
        </div>
      </div>
    </dialog>
  );
}
