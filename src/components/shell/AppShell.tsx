"use client";

import { UserAvatar } from "@/components/UserAvatar";
import { Wallet, BookOpen, Bot, DoorOpen, ChevronDown, CircleHelp, ExternalLink, Plug, Settings, LayoutDashboard, type LucideIcon, PanelLeft, ScanSearch, Search, Send, UserRound, BellRing, X, ArrowLeftRight } from "lucide-react";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { Fragment, useCallback, useEffect, useState } from "react";
import { AgentChat } from "@/components/AgentChat";
import { BrandMark } from "@/components/BrandMark";
import { GithubIcon, XIcon } from "@/components/BrandIcons";
import { Kbd, type IconComponent } from "@/components/kit/kit";
import { ShellSkeleton } from "@/components/skeletons";
import { SignInScreen } from "@/components/SignInScreen";
import { SearchDialog } from "@/components/SearchDialog";
import { ToastHost } from "@/components/ToastHost";
import { WelcomeDialog } from "@/components/shell/WelcomeDialog";
import { AlertsBell, badgeText } from "@/components/shell/AlertsBell";
import { useMe } from "@/components/useMe";
import { useScrollLock } from "@/components/useScrollLock";
import { useUnseenAlerts } from "@/components/useUnseenAlerts";
import { shortMint } from "@/lib/format.ts";
import { REPO_URL } from "@/lib/links.ts";
import { cn } from "@/lib/utils";

/** `motion` is the small movement the icon makes when its link is hovered or focused (the classes are in globals.css). */
const PAGES: { href: string; label: string; Icon: IconComponent; motion: string }[] = [
  { href: "/dashboard", label: "Overview", Icon: LayoutDashboard, motion: "ico-pop" },
  { href: "/agents", label: "Agents", Icon: Bot, motion: "ico-bob" },
  { href: "/wallets", label: "Wallets", Icon: Wallet, motion: "ico-tilt" },
  { href: "/trades", label: "Trades", Icon: ArrowLeftRight, motion: "ico-swap" },
  { href: "/alerts", label: "Alerts", Icon: BellRing, motion: "ico-ring" },
  { href: "/calls", label: "Call scorecard", Icon: ScanSearch, motion: "ico-scan" },
  { href: "/connections", label: "Connections", Icon: Plug, motion: "ico-plug" },
  { href: "/account", label: "Account", Icon: UserRound, motion: "ico-bob" },
  { href: "/settings", label: "Settings", Icon: Settings, motion: "ico-spin" },
];

/** Where the docs and the team are, all outside the app, so they open in a new tab: Replay's documentation (guides and the public API), and bytegen's GitHub and X. */
const LINKS: { href: string; label: string; motion: string; Icon: (p: { className?: string }) => React.ReactNode }[] = [
  { href: "https://replay.bytegen.dev/docs", label: "Docs", motion: "ico-pop", Icon: ({ className }) => <BookOpen className={className} aria-hidden /> },
  { href: REPO_URL, label: "GitHub", motion: "ico-bob", Icon: GithubIcon },
  { href: "https://x.com/bytegen_dev", label: "X", motion: "ico-pop", Icon: XIcon },
];

const SOON: { label: string; Icon: LucideIcon }[] = [
  { label: "Telegram", Icon: Send },
  { label: "Auto mode", Icon: Bot },
  { label: "Rooms", Icon: DoorOpen },
];

/** The sidebar's foot: who is signed in, linking to the account screen. */
function SidebarAccount({ onNavigate }: { onNavigate: () => void }) {
  const me = useMe();
  if (!me) return <div className="h-14" aria-hidden />;
  return (
    <Link href="/account" onClick={onNavigate} className="flex items-center gap-3 border border-border bg-background/40 px-3 py-2.5 transition-colors hover:border-primary/50" title={me.account.wallet}>
      <UserAvatar wallet={me.account.wallet} avatar={me.account.avatar} size={32} />
      <span className="flex min-w-0 flex-col">
        <span className="truncate text-sm font-bold">{me.account.displayName || shortMint(me.account.wallet)}</span>
        <span className="text-xs capitalize text-muted-foreground">{me.account.plan} plan</span>
      </span>
    </Link>
  );
}

function SidebarBody({ onNavigate, onHelp, onSearch, unseen = 0 }: { onNavigate: () => void; onHelp: () => void; onSearch: () => void; /** How many alerts have not been looked at: shown on the Alerts link. */ unseen?: number }) {
  const pathname = usePathname();
  const [soonOpen, setSoonOpen] = useState(false);
  // The shortcut is ⌘ K on a Mac and Ctrl K elsewhere; which one is known only in the browser.
  const [modifier, setModifier] = useState("");
  useEffect(() => {
    const id = setTimeout(() => setModifier(/Mac|iPhone|iPad/.test(navigator.platform) ? "⌘" : "Ctrl"), 0);
    return () => clearTimeout(id);
  }, []);
  return (
    <div className="flex min-h-full flex-col gap-6 p-4">
      <Link href="/dashboard" onClick={onNavigate} className="group/logo flex items-center gap-3 px-1" aria-label="Replay CoTrader overview">
        <BrandMark size={36} priority className="size-8 shrink-0 object-contain transition-transform duration-300 group-hover/logo:-rotate-6" />
        <span className="font-heading text-2xl font-bold tracking-tight">Replay</span>
        <span className="border border-primary/50 px-1.5 py-0.5 text-xs font-bold text-primary">CoTrader</span>
      </Link>

      <button type="button" onClick={() => { onNavigate(); onSearch(); }} className="nav-link -mt-2 flex h-10 w-full items-center gap-2 border border-border bg-background/40 px-3 text-sm text-muted-foreground transition-colors hover:border-primary/50 hover:text-foreground">
        <Search className="ico ico-search size-4 shrink-0" aria-hidden /> Search…
        {modifier && (
          <span className="ml-auto flex items-center gap-1" aria-hidden>
            <Kbd>{modifier}</Kbd>
            <Kbd>K</Kbd>
          </span>
        )}
      </button>

      <nav aria-label="App" className="flex flex-col gap-1">
        {PAGES.map(({ href, label, Icon, motion }) => {
          // A CoTrader's chat belongs to Agents, so that link stays lit there.
          const active = pathname === href || (href === "/agents" && pathname.startsWith("/chat/"));
          return (
            <Fragment key={href}>
            <Link
              href={href}
              onClick={onNavigate}
              aria-current={active ? "page" : undefined}
              className={cn("nav-link flex h-10 items-center gap-3 border-l-2 px-3 text-sm font-bold transition-colors", active ? "border-primary bg-primary/10 text-primary" : "border-transparent text-muted-foreground hover:bg-secondary hover:text-foreground")}
            >
              <Icon className={cn("ico size-4 shrink-0", motion)} /> {label}
              {href === "/alerts" && unseen > 0 && (
                <span className="ml-auto border border-primary bg-primary px-1.5 text-[10px] font-bold leading-4 tabular-nums text-primary-foreground">
                  {badgeText(unseen)}
                  <span className="sr-only"> new</span>
                </span>
              )}
            </Link>
            </Fragment>
          );
        })}
      </nav>

      <div className="flex flex-col">
        <button type="button" onClick={() => setSoonOpen((o) => !o)} aria-expanded={soonOpen} aria-controls="coming-soon" className="flex h-9 items-center gap-2 px-3 text-xs text-muted-foreground transition-colors hover:text-foreground">
          Coming soon <span className="border border-border px-1.5 text-[10px] tabular-nums">{SOON.length}</span>
          <ChevronDown className={cn("ml-auto size-4 transition-transform duration-300", soonOpen && "rotate-180")} aria-hidden />
        </button>
        {/* It opens and closes by animating its height, so it moves instead of jumping. */}
        <div id="coming-soon" className={cn("grid transition-[grid-template-rows,opacity] duration-300 ease-out", soonOpen ? "grid-rows-[1fr] opacity-100" : "grid-rows-[0fr] opacity-0")} inert={!soonOpen}>
          <div className="overflow-hidden">
            {SOON.map(({ label, Icon }) => (
              <span key={label} className="flex h-9 items-center gap-3 px-3 text-sm text-muted-foreground/60">
                <Icon className="size-4 shrink-0" aria-hidden /> {label}
              </span>
            ))}
          </div>
        </div>
      </div>

      <div className="mt-auto flex flex-col gap-3">
        {LINKS.map(({ href, label, Icon, motion }) => (
          <a key={label} href={href} target="_blank" rel="noopener noreferrer" className="nav-link flex h-9 items-center gap-3 px-3 text-sm text-muted-foreground transition-colors hover:text-foreground">
            <Icon className={cn("ico size-4 shrink-0", motion)} /> {label} <ExternalLink className="ml-auto size-3.5 opacity-60" aria-hidden />
            <span className="sr-only">(opens in a new tab)</span>
          </a>
        ))}
        <button type="button" onClick={onHelp} className="flex h-9 items-center gap-3 px-3 text-sm text-muted-foreground transition-colors hover:text-foreground">
          <CircleHelp className="size-4 shrink-0" aria-hidden /> What&rsquo;s here
        </button>
        <SidebarAccount onNavigate={onNavigate} />
      </div>
    </div>
  );
}

/** The frame around every screen in the app: the sidebar on a wide screen, a top bar with a drawer on a narrow one, and the first-run dialog. */
/** `hasSession` is whether the browser sent a session cookie. It only decides what is drawn while the app asks who is signed in: the dashboard's shape if there is one, the sign-in screen at once if there is not, so a visitor never sees the dashboard flash. */
export function AppShell({ children, hasSession = true }: { children: React.ReactNode; hasSession?: boolean }) {
  const [drawer, setDrawer] = useState(false);
  // While the menu is open over the page, the page does not scroll behind it.
  useScrollLock(drawer);
  const [welcome, setWelcome] = useState(false);
  const [searchOpen, setSearchOpen] = useState(false);
  const [searchQuery, setSearchQuery] = useState("");
  const closeDrawer = useCallback(() => setDrawer(false), []);
  const openWelcome = useCallback(() => {
    setDrawer(false);
    setWelcome(true);
  }, []);
  const closeWelcome = useCallback(() => setWelcome(false), []);
  const me = useMe();
  const signedIn = Boolean(me);
  const feed = useUnseenAlerts(signedIn);

  // Cmd+K (Ctrl+K) opens the search window from anywhere, and closes it if it is open. "replay:welcome" shows the intro (Search can ask for it).
  useEffect(() => {
    if (!signedIn) return;
    const onKey = (e: KeyboardEvent) => {
      if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === "k") {
        e.preventDefault();
        setSearchQuery("");
        setSearchOpen((o) => !o);
      }
    };
    window.addEventListener("keydown", onKey);
    // "replay:search" opens it too, with an optional starting search: this is what /search and /search?q=... do.
    const onSearch = (e: Event) => {
      setSearchQuery(String((e as CustomEvent<{ q?: string }>).detail?.q ?? ""));
      setSearchOpen(true);
    };
    window.addEventListener("keydown", onKey);
    window.addEventListener("replay:welcome", openWelcome);
    window.addEventListener("replay:search", onSearch);
    return () => {
      window.removeEventListener("keydown", onKey);
      window.removeEventListener("replay:welcome", openWelcome);
      window.removeEventListener("replay:search", onSearch);
    };
  }, [signedIn, openWelcome]);

  // Nothing inside the app is for a visitor: they get the sign-in screen at whatever address they opened.
  if (me === null) return <SignInScreen />;
  if (me === undefined) return hasSession ? <ShellSkeleton /> : <SignInScreen />;

  return (
    <div className="flex min-h-dvh w-full flex-1 md:flex-row">
      <aside className="sticky top-0 hidden h-dvh w-64 shrink-0 overflow-y-auto overscroll-contain border-r border-border bg-card [scrollbar-width:none] md:block [&::-webkit-scrollbar]:hidden">
        <SidebarBody onNavigate={closeDrawer} onHelp={openWelcome} onSearch={() => { setSearchQuery(""); setSearchOpen(true); }} unseen={feed.unseen.length} />
      </aside>

      <div className="flex min-w-0 flex-1 flex-col">
        <header className="header-bar sticky top-0 z-40 flex items-center gap-3 border-b border-border px-[max(1rem,env(safe-area-inset-left))] py-2.5 md:hidden">
          <button type="button" onClick={() => setDrawer(true)} aria-label="Open menu" className="-ml-2 grid size-10 place-items-center">
            <PanelLeft className="size-5" aria-hidden />
          </button>
          <Link href="/dashboard" aria-label="Replay CoTrader overview" className="flex items-center gap-3">
            <BrandMark size={28} className="size-7 object-contain" />
            <span className="font-heading text-xl font-bold tracking-tight">Replay</span>
          </Link>
          <div className="-mr-2 ml-auto flex items-center">
            <button type="button" onClick={() => { setSearchQuery(""); setSearchOpen(true); }} aria-label="Search" className="grid size-10 place-items-center text-muted-foreground transition-colors hover:text-foreground">
              <Search className="size-5" aria-hidden />
            </button>
            {/* Only the docs on a phone: GitHub and X are in the menu. */}
            {LINKS.filter((l) => l.label === "Docs").map(({ href, label, Icon }) => (
              <a key={label} href={href} target="_blank" rel="noopener noreferrer" aria-label={`${label} (opens in a new tab)`} className="grid size-10 place-items-center text-muted-foreground transition-colors hover:text-foreground">
                <Icon className="size-5" />
              </a>
            ))}
            {/* The bell is the last icon: the one nearest the edge, where a thumb reaches. */}
            <AlertsBell alerts={feed.unseen} now={feed.now} onSeen={feed.markSeen} />
          </div>
        </header>

        <main className="stagger-in mx-auto w-full max-w-5xl flex-1 px-[max(1rem,env(safe-area-inset-left))] py-6 pr-[max(1rem,env(safe-area-inset-right))] pb-20 sm:px-8 sm:py-10 sm:pb-24">{children}</main>
      </div>

      {/* The drawer is always there and slides in and out (and the dimming fades), so it moves instead of appearing. While shut it cannot be reached by keyboard or screen reader. */}
      <div className={cn("fixed inset-0 z-50 md:hidden", drawer ? "pointer-events-auto" : "pointer-events-none")} inert={!drawer} aria-hidden={!drawer}>
        {/* The dimmed backdrop is not pressed in like a button: it fills the screen, and shrinking it shows the page's edges behind it. */}
        <button type="button" aria-label="Close menu" onClick={closeDrawer} className={cn("no-press absolute inset-0 touch-none bg-black/70 transition-opacity duration-300", drawer ? "opacity-100" : "opacity-0")} />
        <div className={cn("relative h-full w-72 max-w-[85vw] overflow-y-auto overscroll-contain border-r border-border bg-card pt-[env(safe-area-inset-top)] [scrollbar-width:none] transition-transform [&::-webkit-scrollbar]:hidden duration-300 ease-[cubic-bezier(0.16,1,0.3,1)]", drawer ? "translate-x-0" : "-translate-x-full")}>
          <button type="button" onClick={closeDrawer} aria-label="Close menu" className="absolute right-2 top-3 grid size-9 place-items-center text-muted-foreground">
            <X className="size-5" aria-hidden />
          </button>
          <SidebarBody onNavigate={closeDrawer} onHelp={openWelcome} onSearch={() => { setSearchQuery(""); setSearchOpen(true); }} unseen={feed.unseen.length} />
        </div>
      </div>

      <AgentChat />
      <ToastHost />
      <SearchDialog open={searchOpen} onOpenChange={setSearchOpen} initialQuery={searchQuery} />
      <WelcomeDialog open={welcome} onClose={closeWelcome} onAutoOpen={openWelcome} />
    </div>
  );
}
