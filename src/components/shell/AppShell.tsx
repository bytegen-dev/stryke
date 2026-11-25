"use client";

import { Bot, CircleHelp, Eye, LayoutDashboard, type LucideIcon, Menu, MessagesSquare, ScanSearch, Send, UserRound, BellRing, X } from "lucide-react";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { useCallback, useState } from "react";
import { BrandMark } from "@/components/BrandMark";
import { MarkLoader } from "@/components/MarkLoader";
import { SignInScreen } from "@/components/SignInScreen";
import { WelcomeDialog } from "@/components/shell/WelcomeDialog";
import { useMe } from "@/components/useMe";
import { shortMint } from "@/lib/format.ts";
import { cn } from "@/lib/utils";

const PAGES: { href: string; label: string; Icon: LucideIcon }[] = [
  { href: "/dashboard", label: "Overview", Icon: LayoutDashboard },
  { href: "/watch", label: "Watch", Icon: Eye },
  { href: "/alerts", label: "Alerts", Icon: BellRing },
  { href: "/calls", label: "Call scorecard", Icon: ScanSearch },
  { href: "/account", label: "Account", Icon: UserRound },
];

const SOON: { label: string; Icon: LucideIcon }[] = [
  { label: "Ask it", Icon: MessagesSquare },
  { label: "Telegram", Icon: Send },
  { label: "Auto mode", Icon: Bot },
];

/** The signed-in part of the sidebar's foot: the wallet, the plan and the credits, or the way to connect. */
function SidebarAccount({ onNavigate }: { onNavigate: () => void }) {
  const me = useMe();
  if (!me) return <div className="h-14" aria-hidden />;
  return (
    <Link href="/account" onClick={onNavigate} className="flex flex-col gap-0.5 border border-border px-3 py-2.5 transition-colors hover:border-primary" title={me.account.wallet}>
      <span className="text-sm font-bold">{shortMint(me.account.wallet)}</span>
      <span className="text-xs text-muted-foreground">
        {me.account.plan} plan &middot; {me.credits.toLocaleString("en-US")} credits
      </span>
    </Link>
  );
}

function SidebarBody({ onNavigate, onHelp }: { onNavigate: () => void; onHelp: () => void }) {
  const pathname = usePathname();
  return (
    <div className="flex h-full flex-col gap-6 p-4">
      <Link href="/dashboard" onClick={onNavigate} className="group/logo flex items-center gap-3 px-1" aria-label="Replay Co-trader overview">
        <BrandMark size={36} priority className="size-8 shrink-0 object-contain transition-transform duration-300 group-hover/logo:-rotate-6" />
        <span className="font-heading text-2xl font-bold tracking-tight">Replay</span>
        <span className="border border-primary/50 px-1.5 py-0.5 text-xs font-bold text-primary">Co-trader</span>
      </Link>

      <nav aria-label="App" className="flex flex-col gap-1">
        {PAGES.map(({ href, label, Icon }) => {
          const active = pathname === href;
          return (
            <Link
              key={href}
              href={href}
              onClick={onNavigate}
              aria-current={active ? "page" : undefined}
              className={cn("flex h-10 items-center gap-3 border-l-2 px-3 text-sm font-bold transition-colors", active ? "border-primary bg-primary/10 text-primary" : "border-transparent text-muted-foreground hover:bg-secondary hover:text-foreground")}
            >
              <Icon className="size-4 shrink-0" aria-hidden /> {label}
            </Link>
          );
        })}
      </nav>

      <div className="flex flex-col gap-1">
        <span className="px-3 text-xs text-muted-foreground">Coming soon</span>
        {SOON.map(({ label, Icon }) => (
          <span key={label} className="flex h-9 items-center gap-3 px-3 text-sm text-muted-foreground/60">
            <Icon className="size-4 shrink-0" aria-hidden /> {label}
          </span>
        ))}
      </div>

      <div className="mt-auto flex flex-col gap-3">
        <button type="button" onClick={onHelp} className="flex h-9 items-center gap-3 px-3 text-sm text-muted-foreground transition-colors hover:text-foreground">
          <CircleHelp className="size-4 shrink-0" aria-hidden /> What&rsquo;s here
        </button>
        <SidebarAccount onNavigate={onNavigate} />
      </div>
    </div>
  );
}

/** The frame around every screen in the app: the sidebar on a wide screen, a top bar with a drawer on a narrow one, and the first-run dialog. */
export function AppShell({ children }: { children: React.ReactNode }) {
  const [drawer, setDrawer] = useState(false);
  const [welcome, setWelcome] = useState(false);
  const closeDrawer = useCallback(() => setDrawer(false), []);
  const openWelcome = useCallback(() => {
    setDrawer(false);
    setWelcome(true);
  }, []);
  const closeWelcome = useCallback(() => setWelcome(false), []);
  const me = useMe();

  // Nothing inside the app is for a visitor: they get the sign-in screen at whatever address they opened.
  if (me === null) return <SignInScreen />;
  if (me === undefined) {
    return (
      <div className="grid min-h-dvh flex-1 place-items-center text-primary">
        <MarkLoader className="size-8" label="Loading" />
      </div>
    );
  }

  return (
    <div className="flex min-h-dvh w-full flex-1 md:flex-row">
      <aside className="sticky top-0 hidden h-dvh w-64 shrink-0 border-r border-border bg-card md:block">
        <SidebarBody onNavigate={closeDrawer} onHelp={openWelcome} />
      </aside>

      <div className="flex min-w-0 flex-1 flex-col">
        <header className="header-bar sticky top-0 z-40 flex items-center gap-3 border-b border-border px-[max(1rem,env(safe-area-inset-left))] py-2.5 md:hidden">
          <button type="button" onClick={() => setDrawer(true)} aria-label="Open menu" className="-ml-2 grid size-10 place-items-center">
            <Menu className="size-5" aria-hidden />
          </button>
          <BrandMark size={28} className="size-7 object-contain" />
          <span className="font-heading text-xl font-bold tracking-tight">Replay</span>
        </header>

        <main className="stagger-in mx-auto w-full max-w-5xl flex-1 px-[max(1rem,env(safe-area-inset-left))] py-6 pr-[max(1rem,env(safe-area-inset-right))] pb-20 sm:px-8 sm:py-10 sm:pb-24">{children}</main>
      </div>

      {drawer && (
        <div className="fixed inset-0 z-50 md:hidden">
          <button type="button" aria-label="Close menu" onClick={closeDrawer} className="absolute inset-0 bg-black/70" />
          <div className="relative h-full w-72 max-w-[85vw] border-r border-border bg-card pt-[env(safe-area-inset-top)]">
            <button type="button" onClick={closeDrawer} aria-label="Close menu" className="absolute right-2 top-3 grid size-9 place-items-center text-muted-foreground">
              <X className="size-5" aria-hidden />
            </button>
            <SidebarBody onNavigate={closeDrawer} onHelp={openWelcome} />
          </div>
        </div>
      )}

      <WelcomeDialog open={welcome} onClose={closeWelcome} onAutoOpen={openWelcome} />
    </div>
  );
}
