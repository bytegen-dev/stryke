"use client";

import { UserAvatar } from "@/components/UserAvatar";
import { Wallet, BookOpen, Bot, DoorOpen, ChevronDown, CircleHelp, ExternalLink, Plug, Settings, LayoutDashboard, type LucideIcon, PanelLeft, PanelLeftClose, PanelLeftOpen, ScanSearch, Search, Send, UserRound, BellRing, X, ArrowLeftRight } from "lucide-react";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { Fragment, useCallback, useEffect, useLayoutEffect, useRef, useState } from "react";
import { createPortal } from "react-dom";
import { AgentChat } from "@/components/AgentChat";
import { BrandMark } from "@/components/BrandMark";
import { GithubIcon, XIcon } from "@/components/BrandIcons";
import { Kbd, type IconComponent } from "@/components/kit/kit";
import { ShellSkeleton } from "@/components/skeletons";
import { SignInScreen } from "@/components/SignInScreen";
import { SearchDialog } from "@/components/SearchDialog";
import { ToastHost } from "@/components/ToastHost";
import { WelcomeDialog } from "@/components/shell/WelcomeDialog";
import { AlertsBell, badgeText, HoverAlertsPopover } from "@/components/shell/AlertsBell";
import { Tooltip, TooltipArrow, TooltipContent, TooltipProvider, TooltipTrigger } from "@/components/ui/tooltip";
import { useMe } from "@/components/useMe";
import { useScrollLock } from "@/components/useScrollLock";
import { useUnseenAlerts } from "@/components/useUnseenAlerts";
import { shortMint } from "@/lib/format.ts";
import { DOCS, REPO_URL } from "@/lib/links.ts";
import type { StoredAlert } from "@/lib/watch/types.ts";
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
  { href: DOCS, label: "Docs", motion: "ico-pop", Icon: ({ className }) => <BookOpen className={className} aria-hidden /> },
  { href: REPO_URL, label: "GitHub", motion: "ico-bob", Icon: GithubIcon },
  { href: "https://x.com/bytegen_dev", label: "X", motion: "ico-pop", Icon: XIcon },
];

const SOON: { label: string; Icon: LucideIcon }[] = [
  { label: "Telegram", Icon: Send },
  { label: "Auto mode", Icon: Bot },
  { label: "Rooms", Icon: DoorOpen },
];

/** Sidebar widths (px). Below COLLAPSE_AT the sidebar switches to its icon-only micro form. */
const MIN_W = 56;
const COLLAPSE_AT = 84;
const DEFAULT_W = 256;
const MAX_W = 384;
const WIDTH_KEY = "replay:sidebar-width";
/** Viewport narrower than this has no room for the full sidebar: it collapses to the micro rail so the page content is not cramped. */
const AUTO_COLLAPSE_BELOW = 1024;

/** A tooltip that opens to the right of its trigger with a left-pointing arrow: used by every icon in the micro sidebar. */
function MicroTip({ label, children }: { label: string; children: React.ReactNode }) {
  return (
    <Tooltip>
      <TooltipTrigger asChild>{children}</TooltipTrigger>
      <TooltipContent side="right" sideOffset={10}>
        {label}
        <TooltipArrow />
      </TooltipContent>
    </Tooltip>
  );
}

/** The sidebar's foot: who is signed in, linking to the account screen. In micro mode it is just the avatar. */
function SidebarAccount({ onNavigate, micro }: { onNavigate: () => void; micro: boolean }) {
  const me = useMe();
  if (!me) return <div className={micro ? "h-10" : "h-14"} aria-hidden />;
  const display = me.account.displayName || shortMint(me.account.wallet);
  const link = (
    <Link href="/account" onClick={onNavigate} title={me.account.wallet} className={cn("flex items-center border border-border bg-background/40 transition-colors hover:border-primary/50", micro ? "grid size-9 place-items-center" : "gap-3 px-3 py-2.5")}>
      <UserAvatar wallet={me.account.wallet} avatar={me.account.avatar} size={micro ? 28 : 32} />
      {!micro && (
        <span className="flex min-w-0 flex-col">
          <span className="truncate text-sm font-bold">{display}</span>
          <span className="text-xs capitalize text-muted-foreground">{me.account.plan} plan</span>
        </span>
      )}
      {micro && <span className="sr-only">{display} (account)</span>}
    </Link>
  );
  return micro ? <MicroTip label={`${display} · ${me.account.plan} plan`}>{link}</MicroTip> : link;
}

function SidebarBody({ onNavigate, onHelp, onSearch, unseen = 0, hoverAlerts, micro, onExpand, onCollapse }: { onNavigate: () => void; onHelp: () => void; onSearch: () => void; /** How many alerts have not been looked at: shown on the Alerts link. */ unseen?: number; /** When set, hovering the Alerts link opens the alerts dropdown. Only the desktop sidebar passes this. */ hoverAlerts?: { alerts: StoredAlert[]; now: number; onSeen: () => void }; /** True when the sidebar is in its icon-only micro form. */ micro: boolean; /** Expand the sidebar back to its full width (micro mode only). */ onExpand: () => void; /** Collapse the sidebar to its micro form (expanded mode only). */ onCollapse: () => void }) {
  const pathname = usePathname();
  const [soonOpen, setSoonOpen] = useState(false);
  // The shortcut is ⌘ K on a Mac and Ctrl K elsewhere; which one is known only in the browser.
  const [modifier, setModifier] = useState("");
  useEffect(() => {
    const id = setTimeout(() => setModifier(/Mac|iPhone|iPad/.test(navigator.platform) ? "⌘" : "Ctrl"), 0);
    return () => clearTimeout(id);
  }, []);

  // A single tooltip shared by every nav item in the micro sidebar: it glides from item to item and its width animates to fit each label.
  const [hovered, setHovered] = useState<{ label: string; top: number; left: number } | null>(null);
  const tipRef = useRef<HTMLDivElement>(null);
  const labelRef = useRef<HTMLSpanElement>(null);
  const [tipWidth, setTipWidth] = useState(0);
  useLayoutEffect(() => {
    const el = tipRef.current;
    const span = labelRef.current;
    if (!el || !span) return;
    const cs = getComputedStyle(el);
    const extra =
      parseFloat(cs.paddingLeft) + parseFloat(cs.paddingRight) + parseFloat(cs.borderLeftWidth) + parseFloat(cs.borderRightWidth);
    setTipWidth(span.offsetWidth + extra);
  }, [hovered?.label]);
  const enterItem = (e: React.MouseEvent<HTMLElement>, label: string) => {
    const r = e.currentTarget.getBoundingClientRect();
    setHovered({ label, top: r.top + r.height / 2, left: r.right });
  };

  // Micro mode: icons only, tooltips to the right, no "coming soon", logo + expand button at the top.
  if (micro) {
    return (
      <TooltipProvider delayDuration={120}>
        <div className="flex min-h-full flex-col items-center gap-2 px-2 py-4">
          <div className="flex w-full items-center justify-center gap-1">
            <Link href="/dashboard" onClick={onNavigate} aria-label="Replay CoTrader overview" className="grid place-items-center">
              <BrandMark size={28} priority className="size-7 object-contain" />
            </Link>
            <button type="button" onClick={onExpand} aria-label="Expand sidebar" className="grid size-7 place-items-center rounded-none text-muted-foreground transition-colors hover:bg-secondary hover:text-foreground">
              <PanelLeftOpen className="size-4" aria-hidden />
            </button>
          </div>

        <MicroTip label="Search">
          <button type="button" onClick={() => { onNavigate(); onSearch(); }} aria-label="Search" className="nav-link mt-1 grid size-9 place-items-center text-muted-foreground transition-colors hover:bg-secondary hover:text-foreground">
            <Search className="ico ico-search size-4" aria-hidden />
          </button>
        </MicroTip>

        <nav aria-label="App" onMouseLeave={() => setHovered(null)} className="relative flex w-full flex-col items-center gap-1">
          {PAGES.map(({ href, label, Icon, motion }) => {
            const active = pathname === href || (href === "/agents" && pathname.startsWith("/chat/"));
            const link = (
              <Link
                href={href}
                onClick={onNavigate}
                aria-current={active ? "page" : undefined}
                aria-label={label}
                onMouseEnter={(e) => {
                  if (href === "/alerts" && hoverAlerts) setHovered(null);
                  else enterItem(e, label);
                }}
                className={cn("nav-link relative grid size-9 place-items-center border-l-2 transition-colors", active ? "border-primary bg-primary/10 text-primary" : "border-transparent text-muted-foreground hover:bg-secondary hover:text-foreground")}
              >
                <Icon className={cn("ico size-4", motion)} />
                {href === "/alerts" && unseen > 0 && (
                  <span aria-hidden className="absolute right-0.5 top-0.5 grid h-4 min-w-4 place-items-center border border-primary bg-primary px-1 text-[10px] font-bold leading-none tabular-nums text-primary-foreground">
                    {badgeText(unseen)}
                  </span>
                )}
              </Link>
            );
            if (href === "/alerts" && hoverAlerts) {
              // The Alerts link opens its own dropdown on hover, so it does not use the shared label tooltip.
              return (
                <HoverAlertsPopover key={href} alerts={hoverAlerts.alerts} now={hoverAlerts.now} onSeen={hoverAlerts.onSeen} trigger={() => link} fullWidth={false} />
              );
            }
            return <Fragment key={href}>{link}</Fragment>;
          })}

          {/* The one tooltip shared by every item above: it glides to the hovered item and resizes to fit its label.
              Rendered in a portal (fixed to the viewport) so the sidebar's vertical scroll does not clip it. */}
          {typeof document !== "undefined" &&
            createPortal(
              <div
                ref={tipRef}
                style={{ top: hovered?.top ?? 0, left: (hovered?.left ?? 0) + 8, width: tipWidth || undefined, opacity: hovered ? 1 : 0 }}
                className="pointer-events-none fixed z-[60] -translate-y-1/2 whitespace-nowrap border border-border bg-popover px-3 py-2 text-xs leading-relaxed text-popover-foreground shadow-md transition-[top,left,width,opacity] duration-200 ease-out"
              >
                {/* The arrow points left at the item. Only its two slanted edges are stroked; the base (against the tooltip) is left open so it merges with the box. */}
                <svg aria-hidden width="10" height="10" viewBox="0 0 10 10" className="absolute left-[-9px] top-1/2 -translate-y-1/2">
                  <polygon points="0,5 10,0 10,10" fill="var(--popover)" />
                  <line x1="0" y1="5" x2="10" y2="0" stroke="var(--border)" strokeWidth="1" />
                  <line x1="0" y1="5" x2="10" y2="10" stroke="var(--border)" strokeWidth="1" />
                </svg>
                <span ref={labelRef} className="inline-block whitespace-nowrap">{hovered?.label}</span>
              </div>,
              document.body
            )}
        </nav>

        <div className="mt-auto flex w-full flex-col items-center gap-1">
          {LINKS.map(({ href, label, Icon, motion }) => (
            <MicroTip key={label} label={`${label} (opens in a new tab)`}>
              <a href={href} target="_blank" rel="noopener noreferrer" aria-label={`${label} (opens in a new tab)`} className="nav-link grid size-9 place-items-center text-muted-foreground transition-colors hover:text-foreground">
                <Icon className={cn("ico size-4", motion)} />
              </a>
            </MicroTip>
          ))}
          <MicroTip label="What's here">
            <button type="button" onClick={onHelp} aria-label="What's here" className="nav-link grid size-9 place-items-center text-muted-foreground transition-colors hover:text-foreground">
              <CircleHelp className="size-4" aria-hidden />
            </button>
          </MicroTip>
          <div className="mt-3 flex w-full justify-center">
            <SidebarAccount onNavigate={onNavigate} micro />
          </div>
        </div>
      </div>
      </TooltipProvider>
    );
  }

  return (
    <div className="flex min-h-full flex-col gap-6 p-4">
      <div className="flex items-center justify-between">
        <Link href="/dashboard" onClick={onNavigate} className="group/logo flex items-center gap-3 px-1" aria-label="Replay CoTrader overview">
          <BrandMark size={36} priority className="size-8 shrink-0 object-contain transition-transform duration-300 group-hover/logo:-rotate-6" />
          <span className="font-heading text-2xl font-bold tracking-tight">Replay</span>
        </Link>
        <button type="button" onClick={onCollapse} aria-label="Collapse sidebar" className="grid size-8 shrink-0 place-items-center text-muted-foreground transition-colors hover:bg-secondary hover:text-foreground">
          <PanelLeftClose className="size-4" aria-hidden />
        </button>
      </div>

      <button type="button" onClick={() => { onNavigate(); onSearch(); }} className="nav-link -mt-2 flex h-10 w-full items-center gap-2 border border-border bg-background/40 px-3 text-sm text-muted-foreground transition-colors hover:border-primary/50 hover:text-foreground">
        <Search className="ico ico-search size-4 shrink-0" aria-hidden /> <span className="truncate">Search…</span>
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
          const link = (
            <Link
              href={href}
              onClick={onNavigate}
              aria-current={active ? "page" : undefined}
              className={cn("nav-link flex h-10 min-w-0 items-center gap-3 border-l-2 px-3 text-sm font-bold transition-colors", active ? "border-primary bg-primary/10 text-primary" : "border-transparent text-muted-foreground hover:bg-secondary hover:text-foreground")}
            >
              <Icon className={cn("ico size-4 shrink-0", motion)} /> <span className="truncate">{label}</span>
              {href === "/alerts" && unseen > 0 && (
                <span className="ml-auto border border-primary bg-primary px-1.5 text-[10px] font-bold leading-4 tabular-nums text-primary-foreground">
                  {badgeText(unseen)}
                  <span className="sr-only"> new</span>
                </span>
              )}
            </Link>
          );
          return (
            <Fragment key={href}>
              {href === "/alerts" && hoverAlerts ? (
                <HoverAlertsPopover alerts={hoverAlerts.alerts} now={hoverAlerts.now} onSeen={hoverAlerts.onSeen} trigger={() => link} />
              ) : (
                link
              )}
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
                <Icon className="size-4 shrink-0" aria-hidden /> <span className="truncate">{label}</span>
              </span>
            ))}
          </div>
        </div>
      </div>

      <div className="mt-auto flex flex-col gap-3">
        {LINKS.map(({ href, label, Icon, motion }) => (
          <a key={label} href={href} target="_blank" rel="noopener noreferrer" className="nav-link flex h-9 min-w-0 items-center gap-3 px-3 text-sm text-muted-foreground transition-colors hover:text-foreground">
            <Icon className={cn("ico size-4 shrink-0", motion)} /> <span className="truncate">{label}</span> <ExternalLink className="ml-auto size-3.5 shrink-0 opacity-60" aria-hidden />
            <span className="sr-only">(opens in a new tab)</span>
          </a>
        ))}
        <button type="button" onClick={onHelp} className="flex h-9 min-w-0 items-center gap-3 px-3 text-sm text-muted-foreground transition-colors hover:text-foreground">
          <CircleHelp className="size-4 shrink-0" aria-hidden /> <span className="truncate">What&rsquo;s here</span>
        </button>
        <SidebarAccount onNavigate={onNavigate} micro={false} />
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

  // The desktop sidebar width is remembered between visits. Dragging its right edge resizes it; below COLLAPSE_AT it collapses to the micro form.
  const [width, setWidth] = useState<number>(() => {
    if (typeof window === "undefined") return DEFAULT_W;
    const saved = Number(window.localStorage.getItem(WIDTH_KEY));
    return Number.isFinite(saved) && saved >= MIN_W && saved <= MAX_W ? saved : DEFAULT_W;
  });
  const micro = width <= COLLAPSE_AT;
  const dragging = useRef(false);
  // The width animates for button clicks, but not while dragging (a transition would make the edge lag the cursor).
  const [isDragging, setIsDragging] = useState(false);
  // Anchor for a smooth drag: where the pointer was and how wide the sidebar was when the drag began.
  const dragStartX = useRef(0);
  const dragStartW = useRef(0);
  // When the window is narrow the full sidebar would cramp the page, so it collapses to the micro rail regardless of the saved width.
  const [viewport, setViewport] = useState<number>(() => (typeof window === "undefined" ? 1280 : window.innerWidth));
  const cramped = viewport < AUTO_COLLAPSE_BELOW;
  const microOrCramped = micro || cramped;
  // When cramped the rail collapses to its micro width; the saved width is kept so widening the window restores it.
  const renderedWidth = cramped ? MIN_W : width;
  useEffect(() => {
    const onResize = () => setViewport(window.innerWidth);
    onResize();
    window.addEventListener("resize", onResize);
    return () => window.removeEventListener("resize", onResize);
  }, []);
  useEffect(() => {
    const onMove = (e: PointerEvent) => {
      if (!dragging.current) return;
      // Resize from the drag anchor so grabbing anywhere on the handle does not jump the edge under the cursor.
      const next = dragStartW.current + (e.clientX - dragStartX.current);
      setWidth(Math.min(MAX_W, Math.max(MIN_W, next)));
    };
    const onUp = () => {
      dragging.current = false;
      setIsDragging(false);
      document.body.style.cursor = "";
      document.body.style.userSelect = "";
    };
    window.addEventListener("pointermove", onMove);
    window.addEventListener("pointerup", onUp);
    return () => {
      window.removeEventListener("pointermove", onMove);
      window.removeEventListener("pointerup", onUp);
    };
  }, []);
  useEffect(() => {
    try {
      window.localStorage.setItem(WIDTH_KEY, String(width));
    } catch {
      /* private window: the width still applies for this visit */
    }
  }, [width]);
  const startDrag = useCallback((e: React.PointerEvent) => {
    dragging.current = true;
    setIsDragging(true);
    dragStartX.current = e.clientX;
    // From the collapsed rail, jump straight to the default width so the cramped in-between stage is never shown;
    // the rest of the drag then grows/shrinks from there.
    if (microOrCramped) {
      dragStartW.current = DEFAULT_W;
      setWidth(DEFAULT_W);
    } else {
      dragStartW.current = width;
    }
    (e.target as HTMLElement).setPointerCapture?.(e.pointerId);
    document.body.style.cursor = "col-resize";
    document.body.style.userSelect = "none";
  }, [microOrCramped, width]);
  const expandSidebar = useCallback(() => setWidth(DEFAULT_W), []);
  const collapseSidebar = useCallback(() => setWidth(MIN_W), []);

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
      <aside
        style={{ width: renderedWidth }}
        className={cn("sticky top-0 relative hidden h-dvh shrink-0 overflow-y-auto overscroll-contain border-r border-border bg-card [scrollbar-width:none] md:block [&::-webkit-scrollbar]:hidden", !isDragging && "transition-[width] duration-300 ease-[cubic-bezier(0.16,1,0.3,1)]")}
      >
        <SidebarBody onNavigate={closeDrawer} onHelp={openWelcome} onSearch={() => { setSearchQuery(""); setSearchOpen(true); }} unseen={feed.unseen.length} hoverAlerts={{ alerts: feed.unseen, now: feed.now, onSeen: feed.markSeen }} micro={microOrCramped} onExpand={expandSidebar} onCollapse={collapseSidebar} />
        {/* The drag handle: a thin strip on the right edge the person can grab to resize the sidebar. */}
        <div
          onPointerDown={startDrag}
          role="separator"
          aria-orientation="vertical"
          aria-label="Resize sidebar"
          aria-valuenow={width}
          aria-valuemin={MIN_W}
          aria-valuemax={MAX_W}
          className="absolute right-0 top-0 z-10 h-full w-1 cursor-col-resize touch-none bg-transparent transition-colors hover:bg-primary/40 active:bg-primary/60"
        />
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
          <SidebarBody onNavigate={closeDrawer} onHelp={openWelcome} onSearch={() => { setSearchQuery(""); setSearchOpen(true); }} unseen={feed.unseen.length} micro={false} onExpand={expandSidebar} onCollapse={collapseSidebar} />
        </div>
      </div>

      <AgentChat />
      <ToastHost />
      <SearchDialog open={searchOpen} onOpenChange={setSearchOpen} initialQuery={searchQuery} />
      <WelcomeDialog open={welcome} onClose={closeWelcome} onAutoOpen={openWelcome} />
    </div>
  );
}
