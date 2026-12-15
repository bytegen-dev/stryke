"use client";

import { DemoMenuItem, DemoTag } from "@/components/demo/DemoSwitch";
import { UserAvatar } from "@/components/UserAvatar";
import { Popover, PopoverContent, PopoverTrigger } from "@/components/ui/popover";
import { LogOut, Wallet, BookOpen, Bot, DoorOpen, ChevronDown, CircleHelp, ExternalLink, Plug, Settings, LayoutDashboard, type LucideIcon, PanelLeft, PanelLeftClose, PanelLeftOpen, ScanSearch, Search, Send, UserRound, BellRing, X, Gauge, NotebookPen, Rocket, Cpu } from "lucide-react";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { Fragment, useCallback, useEffect, useLayoutEffect, useRef, useState } from "react";
import { createPortal } from "react-dom";
import { AgentChat } from "@/components/AgentChat";
import { CreateAgent } from "@/components/CreateAgent";
import { DemoConfirm } from "@/components/demo/DemoConfirm";
import { BrandMark, Wordmark } from "@/components/BrandMark";
import { GithubIcon, PolymarketIcon, XIcon } from "@/components/BrandIcons";
import { PentagramIcon } from "@/components/home/PentagramIcon";
import { PerpsNavLogo } from "@/components/perps/PerpsLogo";
import { SignOutDialog } from "@/components/SignOutDialog";
import { Kbd, type IconComponent } from "@/components/kit/kit";
import { ShellSkeleton } from "@/components/skeletons";
import { SignInScreen } from "@/components/SignInScreen";
import { SearchDialog } from "@/components/SearchDialog";
import { ToastHost } from "@/components/ToastHost";
import { WelcomeDialog } from "@/components/shell/WelcomeDialog";
import { AlertsBell, AlertsDropdownBody, badgeText, HoverAlertsPopover } from "@/components/shell/AlertsBell";
import { useMe } from "@/components/useMe";
import { useScrollLock } from "@/components/useScrollLock";
import { useUnseenAlerts } from "@/components/useUnseenAlerts";
import { shortMint } from "@/lib/format.ts";
import { DOCS, REPO_URL } from "@/lib/links.ts";
import { motionReduced } from "@/lib/settings.ts";
import { useSwipeClose } from "@/components/shell/useSwipeClose";
import type { StoredAlert } from "@/lib/watch/types.ts";
import { cn } from "@/lib/utils";
import { PerpAlertsHost } from "@/components/perps/PerpAlertsHost";
import { PredictAlertsHost } from "@/components/predict/PredictAlertsHost";
import { DemoAlertsHost } from "@/components/paper/DemoAlertsHost";
import { useTranslations } from "next-intl";
import { PaperTradeHost } from "@/components/paper/PaperTradeHost";
import { CopyChangeHost } from "@/components/perps/CopyChangeHost";
import { CopyReviewHost } from "@/components/perps/CopyReviewHost";
import { PerpTradeHost } from "@/components/perps/PerpTradeHost";
import { StrikeTradeHost } from "@/components/perps/StrikeTradeHost";
import { PredictTradeHost } from "@/components/predict/PredictTradeHost";
import { SyncOnOpen } from "@/components/SyncOnOpen";

/** The sidebar, in groups with a line between them: what is yours, where you trade, then what you look back on. */
const GROUP_STARTS = new Set(["/movers", "/journal"]);

/** `motion` is the small movement the icon makes when its link is hovered or focused (the classes are in globals.css). */
const PAGES: { href: string; id: string; label: string; Icon: IconComponent; motion: string }[] = [
  { href: "/home", id: "home", label: "Altar", Icon: PentagramIcon, motion: "ico-spin" },
  { href: "/dashboard", id: "overview", label: "Dashboard", Icon: LayoutDashboard, motion: "ico-pop" },
  { href: "/agents", id: "agents", label: "Agents", Icon: Bot, motion: "ico-bob" },
  { href: "/wallets", id: "wallets", label: "Wallets", Icon: Wallet, motion: "ico-tilt" },
  { href: "/movers", id: "movers", label: "Movers", Icon: Rocket, motion: "ico-bob" },
  { href: "/perps", id: "perps", label: "Perps", Icon: PerpsNavLogo, motion: "ico-bob" },
  { href: "/predict", id: "predict", label: "Predict", Icon: PolymarketIcon, motion: "ico-pop" },
  { href: "/journal", id: "journal", label: "Journal", Icon: NotebookPen, motion: "ico-tilt" },
  { href: "/autopilot", id: "autopilot", label: "Autopilot", Icon: Cpu, motion: "ico-tilt" },
  { href: "/alerts", id: "alerts", label: "Alerts", Icon: BellRing, motion: "ico-ring" },
  { href: "/research", id: "research", label: "Research", Icon: Gauge, motion: "ico-scan" },
  { href: "/calls", id: "calls", label: "Call scorecard", Icon: ScanSearch, motion: "ico-scan" },
];

/** The screens about the person rather than the market: in the menu that opens from who is signed in, at the sidebar's foot. */
const ACCOUNT_PAGES: typeof PAGES = [
  { href: "/account", id: "account", label: "Account", Icon: UserRound, motion: "ico-bob" },
  { href: "/connections", id: "connections", label: "Connections", Icon: Plug, motion: "ico-plug" },
  { href: "/settings", id: "settings", label: "Settings", Icon: Settings, motion: "ico-spin" },
];

/** Where the docs and the team are, all outside the app, so they open in a new tab: Stryke's guides, and bytegen's GitHub and X. */
const LINKS: { href: string; label: string; motion: string; Icon: (p: { className?: string }) => React.ReactNode }[] = [
  { href: DOCS, label: "Docs", motion: "ico-pop", Icon: ({ className }) => <BookOpen className={className} aria-hidden /> },
  { href: REPO_URL, label: "GitHub", motion: "ico-bob", Icon: GithubIcon },
  { href: "https://x.com/bytegen_dev", label: "X", motion: "ico-pop", Icon: XIcon },
];

const SOON: { id: string; label: string; Icon: (props: { className?: string }) => React.ReactNode }[] = [
  { id: "telegram", label: "Telegram", Icon: Send },
  { id: "rooms", label: "Rooms", Icon: DoorOpen },
];

/** Sidebar widths (px). Below COLLAPSE_AT the sidebar switches to its icon-only micro form, so the labels are never crammed. */
const MIN_W = 56;
const COLLAPSE_AT = 160;
const DEFAULT_W = 256;
const MAX_W = 384;
const WIDTH_KEY = "replay:sidebar-width";
/** Viewport narrower than this has no room for the full sidebar: it collapses to the micro rail so the page content is not cramped. */
const AUTO_COLLAPSE_BELOW = 1024;

/** The sidebar's foot: who is signed in, opening the account menu (Account, Connections, Settings). In micro mode it is just the avatar. */
function SidebarAccount({ onNavigate, micro, onEnter }: { onNavigate: () => void; micro: boolean; /** Called in micro mode when the avatar is hovered, so the shared tooltip can show the name and plan. */ onEnter?: (e: React.MouseEvent<HTMLElement>, label: string) => void }) {
  const t = useTranslations("nav");
  const pathname = usePathname();
  const [open, setOpen] = useState(false);
  const [leaving, setLeaving] = useState(false);
  const ta = useTranslations("account");
  const me = useMe();
  if (!me) return <div className={micro ? "h-10" : "h-14"} aria-hidden />;
  const display = me.account.displayName || shortMint(me.account.wallet);
  const current = ACCOUNT_PAGES.some((p) => p.href === pathname);
  const trigger = (
    <button
      type="button"
      title={me.account.wallet}
      onMouseEnter={micro && onEnter ? (e) => onEnter(e, display) : undefined}
      className={cn("bg-background/40 transition-colors hover:border-primary/50", micro ? "grid size-9 place-items-center" : "pulse-once flex w-full items-center gap-3 border border-border px-3 py-2.5 text-left", current && "border-primary/50")}
    >
      {!micro && <span aria-hidden className="pulse-layer" />}
      {/* In micro mode the avatar fills its 36px box; the avatar keeps its own border so there is no double frame. */}
      <UserAvatar wallet={me.account.wallet} avatar={me.account.avatar} size={micro ? 36 : 32} />
      {!micro && (
        <span className="flex min-w-0 flex-1 flex-col">
          <span className="truncate text-sm font-medium">{display}</span>
        </span>
      )}
      {!micro && <ChevronDown className={cn("size-4 shrink-0 text-muted-foreground transition-transform", !open && "rotate-180")} aria-hidden />}
      {micro && <span className="sr-only">{display} (account)</span>}
    </button>
  );
  return (
    <>
    <Popover open={open} onOpenChange={setOpen}>
      <PopoverTrigger asChild>{trigger}</PopoverTrigger>
      <PopoverContent side={micro ? "right" : "top"} align={micro ? "end" : "center"} sideOffset={8} className="w-56 gap-1 rounded-none border border-border p-1 ring-0">
        {ACCOUNT_PAGES.map(({ href, id, Icon, motion }) => (
          <Link key={href} href={href} onClick={() => { setOpen(false); onNavigate(); }} aria-current={pathname === href ? "page" : undefined} className={cn("nav-link flex h-10 items-center gap-3 border-l-2 px-3 text-sm font-medium transition-colors", pathname === href ? "border-primary bg-primary/10 text-primary" : "border-transparent text-muted-foreground hover:bg-secondary hover:text-foreground")}>
            <Icon className={cn("ico size-4 shrink-0", motion)} /> <span className="truncate">{t(id)}</span>
          </Link>
        ))}
        <DemoMenuItem onDone={() => { setOpen(false); onNavigate(); }} />
        <button type="button" onClick={() => { setOpen(false); setLeaving(true); }} className="nav-link flex h-10 items-center gap-3 border-l-2 border-t border-l-transparent border-t-border px-3 text-left text-sm font-medium text-muted-foreground transition-colors hover:bg-secondary hover:text-destructive">
          <LogOut className="size-4 shrink-0" aria-hidden /> <span className="truncate">{ta("signOut")}</span>
        </button>
      </PopoverContent>
    </Popover>
    <SignOutDialog open={leaving} onClose={() => setLeaving(false)} />
    </>
  );
}

/** A link's name in the person's language: only "Docs" is a word, the others are brands. */
function useLinkName() {
  const ts = useTranslations("shell");
  return (label: string) => (label === "Docs" ? ts("docs") : label);
}

function SidebarBody({ onNavigate, onHelp, onSearch, unseen = 0, hoverAlerts, micro, onExpand, onCollapse, onClose }: { /** Closes the menu: set where the sidebar is a menu over the page (a phone), which puts an X in its header. */ onClose?: () => void; onNavigate: () => void; onHelp: () => void; onSearch: () => void; /** How many alerts have not been looked at: shown on the Alerts link. */ unseen?: number; /** When set, hovering the Alerts link opens the alerts dropdown. Only the desktop sidebar passes this. */ hoverAlerts?: { alerts: StoredAlert[]; now: number; onSeen: () => void; onDismiss: (id: number) => void; onRead: (id: number) => void }; /** True when the sidebar is in its icon-only micro form. */ micro: boolean; /** Expand the sidebar back to its full width (micro mode only). */ onExpand: () => void; /** Collapse the sidebar to its micro form (expanded mode only). When omitted (the drawer and overlay panels), the X button closes it instead, so the two controls do not collide. */ onCollapse?: () => void }) {
  const pathname = usePathname();
  const t = useTranslations("nav");
  const ts = useTranslations("shell");
  const linkName = useLinkName();
  const [soonOpen, setSoonOpen] = useState(false);
  // Whether the sidebar has just been collapsed by the person (not loaded collapsed): then the expand button slides down from the
  // logo row, where the collapse button was, to its place under the logo. Worked out while rendering, from the previous mode.
  const [prevMicro, setPrevMicro] = useState(micro);
  const [expandArrives, setExpandArrives] = useState(false);
  if (prevMicro !== micro) {
    setPrevMicro(micro);
    setExpandArrives(micro);
  }
  // The shortcut is ⌘ K on a Mac and Ctrl K elsewhere; which one is known only in the browser.
  const [modifier, setModifier] = useState("");
  useEffect(() => {
    const id = setTimeout(() => setModifier(/Mac|iPhone|iPad/.test(navigator.platform) ? "⌘" : "Ctrl"), 0);
    return () => clearTimeout(id);
  }, []);

  // A single tooltip shared by every item in the micro sidebar (Search, nav links, LINKS, "What's here", profile).
  // It glides between items and morphs its size to fit either a label or (for Alerts) the full alerts dropdown.
  const [hovered, setHovered] = useState<
    | { kind: "label"; label: string; top: number; left: number; /** Vertically center the box on the item (regular icons); false keeps the box's top at `top` (the bell, so it can grow into the dropdown without jumping). */ center: boolean }
    | { kind: "alerts"; top: number; left: number }
    | null
  >(null);
  // The fades under the header and over the profile card show only while there is more to scroll to on that side.
  const root = useRef<HTMLDivElement>(null);
  const [edge, setEdge] = useState({ top: true, bottom: true });
  useEffect(() => {
    const box = root.current?.parentElement;
    if (!box) return;
    const measure = () => setEdge({ top: box.scrollTop <= 2, bottom: box.scrollTop + box.clientHeight >= box.scrollHeight - 2 });
    measure();
    box.addEventListener("scroll", measure, { passive: true });
    const ro = new ResizeObserver(measure);
    ro.observe(box);
    if (root.current) ro.observe(root.current);
    return () => {
      box.removeEventListener("scroll", measure);
      ro.disconnect();
    };
  }, [micro]);
  const tipRef = useRef<HTMLDivElement>(null);
  /** The label tooltip's box just before it turns into the alerts dropdown. */
  const labelBox = useRef<DOMRect | null>(null);
  const labelRef = useRef<HTMLSpanElement>(null);
  const [tipWidth, setTipWidth] = useState(0);
  const alertsLeave = useRef<ReturnType<typeof setTimeout> | null>(null);
  // A short delay before the label tooltip morphs into the full alerts dropdown, so a cursor
  // merely passing over the bell does not slam the big panel onto the screen.
  const alertsSwitch = useRef<ReturnType<typeof setTimeout> | null>(null);
  const ALERTS_SWITCH_DELAY = 450;
  const cancelAlertsLeave = useCallback(() => {
    if (alertsLeave.current) { clearTimeout(alertsLeave.current); alertsLeave.current = null; }
  }, []);
  const cancelAlertsSwitch = useCallback(() => {
    if (alertsSwitch.current) { clearTimeout(alertsSwitch.current); alertsSwitch.current = null; }
  }, []);
  useEffect(() => () => { cancelAlertsLeave(); cancelAlertsSwitch(); }, [cancelAlertsLeave, cancelAlertsSwitch]);

  // The label grows into the dropdown: the box animates from the label's size to the dropdown's, while the dropdown inside keeps its full width (so its text does not rewrap, which
  // is what made it tall at first and then shrink) and is clipped by the growing box.
  useLayoutEffect(() => {
    if (hovered?.kind !== "alerts") return;
    const el = tipRef.current;
    const from = labelBox.current;
    labelBox.current = null;
    if (!el || !from || motionReduced()) return;
    const to = el.getBoundingClientRect();
    el.animate([{ width: `${from.width}px`, height: `${from.height}px` }, { width: `${to.width}px`, height: `${to.height}px` }], { duration: 240, easing: "cubic-bezier(0.16, 1, 0.3, 1)" });
  }, [hovered]);

  useLayoutEffect(() => {
    if (hovered?.kind !== "label") return;
    const el = tipRef.current;
    const span = labelRef.current;
    if (!el || !span) return;
    const cs = getComputedStyle(el);
    const extra = parseFloat(cs.paddingLeft) + parseFloat(cs.paddingRight) + parseFloat(cs.borderLeftWidth) + parseFloat(cs.borderRightWidth);
    setTipWidth(span.offsetWidth + extra);
  }, [hovered]);

  const enterItem = useCallback((e: React.MouseEvent<HTMLElement>, label: string) => {
    // A finger has no hover: the mouse events a tap makes would leave the tooltip stuck open.
    if (!window.matchMedia("(hover: hover)").matches) return;
    cancelAlertsLeave();
    cancelAlertsSwitch();
    const r = e.currentTarget.getBoundingClientRect();
    // Shifted up a hair: most icons' visual centre sits slightly above their box centre.
    setHovered({ kind: "label", label, top: r.top + r.height / 2 - 2, left: r.right, center: true });
  }, [cancelAlertsLeave, cancelAlertsSwitch]);

  const enterAlerts = useCallback((e: React.MouseEvent<HTMLElement>) => {
    if (!window.matchMedia("(hover: hover)").matches) return;
    cancelAlertsLeave();
    cancelAlertsSwitch();
    const r = e.currentTarget.getBoundingClientRect();
    // The label and the dropdown share the same top (the bell's top edge), so morphing between them
    // only changes the width — it looks like the same tooltip growing, not a new dialog popping in.
    setHovered({ kind: "label", label: t("alerts"), top: r.top, left: r.right, center: false });
    alertsSwitch.current = setTimeout(() => {
      // The size of the label box as it is now: the dropdown grows out of it.
      labelBox.current = tipRef.current?.getBoundingClientRect() ?? null;
      setHovered({ kind: "alerts", top: r.top, left: r.right });
    }, ALERTS_SWITCH_DELAY);
  }, [cancelAlertsLeave, cancelAlertsSwitch, t]);

  // Leaving the rail closes label tooltips immediately, but gives the alerts tooltip a 120ms grace so the
  // pointer can move from the bell icon into the dropdown without it snapping shut.
  const leaveRail = useCallback(() => {
    cancelAlertsSwitch();
    setHovered((cur) => {
      if (cur?.kind === "alerts") {
        cancelAlertsLeave();
        alertsLeave.current = setTimeout(() => setHovered(null), 120);
        return cur;
      }
      return null;
    });
  }, [cancelAlertsLeave, cancelAlertsSwitch]);

  // Micro mode: icons only, one shared tooltip to the right, no "coming soon", logo + expand button at the top.
  if (micro) {
    return (
      <div className="flex min-h-full flex-col items-center gap-2 px-2 py-4" onMouseLeave={leaveRail} onClick={() => setHovered(null)}>
        <div className="flex w-full flex-col items-center gap-2">
          <Link href="/home" onClick={onNavigate} aria-label={ts("home")} className="bolt-hover grid size-9 place-items-center">
            <BrandMark size={28} priority className="size-7 object-contain" />
          </Link>
          <button type="button" onClick={onExpand} aria-label={t("expand")} onMouseEnter={(e) => enterItem(e, t("expand"))} className={cn("grid size-9 place-items-center rounded-none text-muted-foreground transition-colors hover:bg-secondary hover:text-foreground", expandArrives && "expand-arrive")}>
            <PanelLeftOpen className="size-4" aria-hidden />
          </button>
        </div>

        <button type="button" onClick={() => { onNavigate(); onSearch(); }} aria-label={t("search")} onMouseEnter={(e) => enterItem(e, t("search"))} className="nav-link mt-1 grid size-9 place-items-center text-muted-foreground transition-colors hover:bg-secondary hover:text-foreground">
          <Search className="ico ico-search size-4" aria-hidden />
        </button>

        <nav aria-label={ts("app")} className="relative flex w-full flex-col items-center gap-1">
          {PAGES.map(({ href, id, Icon, motion }) => {
          const label = t(id);
            const active = pathname === href || (href === "/agents" && (pathname.startsWith("/chat/") || pathname.startsWith("/agents/"))) || (href === "/demo" && pathname.startsWith("/demo/")) || (href === "/predict" && pathname.startsWith("/predict/"));
            return (
              <Fragment key={href}>
              {GROUP_STARTS.has(href) && <span aria-hidden className="my-1 h-px w-5 bg-border" />}
              <Link
                href={href}
                onClick={onNavigate}
                aria-current={active ? "page" : undefined}
                aria-label={label}
                onMouseEnter={(e) => { if (href === "/alerts" && hoverAlerts) enterAlerts(e); else enterItem(e, label); }}
                className={cn("nav-link relative grid size-9 place-items-center border-l-2 transition-colors", active ? "border-primary bg-primary/10 text-primary" : "border-transparent text-muted-foreground hover:bg-secondary hover:text-foreground")}
              >
                <Icon className={cn("ico size-4", motion)} />
                {href === "/alerts" && unseen > 0 && (
                  <span aria-hidden className="absolute right-0.5 top-0.5 grid h-4 min-w-4 place-items-center border border-primary bg-primary px-1 text-[10px] font-bold leading-none tabular-nums text-primary-foreground">
                    {badgeText(unseen)}
                  </span>
                )}
              </Link>
              </Fragment>
            );
          })}
        </nav>

        <div className="mt-auto flex w-full flex-col items-center gap-1">
          {LINKS.map(({ href, label, Icon, motion }) => (
            <a key={label} href={href} target="_blank" rel="noopener noreferrer" aria-label={ts("newTab", { label: linkName(label) })} onMouseEnter={(e) => enterItem(e, ts("newTab", { label: linkName(label) }))} className="nav-link grid size-9 place-items-center text-muted-foreground transition-colors hover:text-foreground">
              <Icon className={cn("ico size-4", motion)} />
            </a>
          ))}
          <button type="button" onClick={onHelp} aria-label={ts("whatsHere")} onMouseEnter={(e) => enterItem(e, ts("whatsHere"))} className="nav-link grid size-9 place-items-center text-muted-foreground transition-colors hover:text-foreground">
            <CircleHelp className="size-4" aria-hidden />
          </button>
          <div className="mt-3 flex w-full justify-center">
            <SidebarAccount onNavigate={onNavigate} micro onEnter={enterItem} />
          </div>
        </div>

        {/* The one tooltip shared by every item above: it glides to the hovered item and resizes to fit a label or
            the alerts dropdown. Rendered in a portal (fixed to the viewport) so the sidebar's scroll does not clip it. */}
        {hovered && createPortal(
          <div
            ref={tipRef}
            style={{ top: hovered.top, left: hovered.left + 14, width: hovered.kind === "alerts" ? undefined : tipWidth || undefined }}
            className={cn(
              "fixed z-[60] border border-border bg-popover text-xs leading-relaxed text-popover-foreground shadow-md duration-200 ease-out",
              hovered.kind === "alerts" ? "transition-[top,left]" : "transition-[top,left,width]",
              hovered.kind === "label" && hovered.center ? "-translate-y-1/2" : "",
              hovered.kind === "alerts"
                ? "pointer-events-auto w-[min(24rem,calc(100vw-1.5rem))]"
                : "pointer-events-none whitespace-nowrap px-3 py-2"
            )}
            onMouseEnter={hovered.kind === "alerts" ? cancelAlertsLeave : undefined}
            onMouseLeave={hovered.kind === "alerts" ? () => { alertsLeave.current = setTimeout(() => setHovered(null), 120); } : undefined}
          >
            {/* Arrow points left at the item. Only its two slanted edges are stroked; the base (against the tooltip)
                is left open so it merges with the box. Centered labels sit at the vertical middle; the bell's label
                and its dropdown share the bell's top edge, so the arrow sits 13px down (apex on the 36px bell's centre). */}
            <svg aria-hidden width="10" height="10" viewBox="0 0 10 10" className={cn("absolute left-[-9px]", hovered.kind === "label" && hovered.center ? "top-1/2 -translate-y-1/2" : "top-[13px]")}>
              <polygon points="0,5 10,0 10,10" fill="var(--popover)" />
              <line x1="0" y1="5" x2="10" y2="0" stroke="var(--border)" strokeWidth="1" />
              <line x1="0" y1="5" x2="10" y2="10" stroke="var(--border)" strokeWidth="1" />
            </svg>
            {hovered.kind === "alerts" && hoverAlerts ? (
              <div className="h-full overflow-hidden">
                <div className="w-[min(24rem,calc(100vw-1.5rem))]">
                  <AlertsDropdownBody alerts={hoverAlerts.alerts} now={hoverAlerts.now} onSeen={hoverAlerts.onSeen} onDismiss={hoverAlerts.onDismiss} onRead={hoverAlerts.onRead} onClose={() => setHovered(null)} />
                </div>
              </div>
            ) : (
              <span ref={labelRef} className="inline-block whitespace-nowrap">
                {hovered.kind === "label" ? (
                  (() => {
                    const m = hovered.label.match(/^(.*?)( \(opens in a new tab\))?$/);
                    return m ? (
                      <>
                        {m[1]}
                        {m[2] && <span className="text-muted-foreground/60">{m[2]}</span>}
                      </>
                    ) : (
                      hovered.label
                    );
                  })()
                ) : (
                  ""
                )}
              </span>
            )}
          </div>,
          document.body
        )}
      </div>
    );
  }

  return (
    <div ref={root} className="flex min-h-full flex-col">
      {/* The header and the profile card stay at the top and bottom while the rest scrolls beneath them; a soft fade under and over them shows it. */}
      <div className="sticky top-0 z-20 flex flex-col gap-4 bg-card px-4 pb-0 pt-[calc(env(safe-area-inset-top)+1rem)]">
      <span aria-hidden className={cn("pointer-events-none absolute inset-x-0 top-full h-8 bg-gradient-to-b from-card to-transparent transition-opacity duration-200", edge.top ? "opacity-0" : "opacity-100")} />
      <div className="flex items-center justify-between">
        <Link href="/home" onClick={onNavigate} className="bolt-hover flex items-center gap-3 px-1" aria-label={ts("home")}>
          <BrandMark size={36} priority className="size-8 shrink-0" />
          <Wordmark className="h-6" />
        </Link>
        <DemoTag className="mr-auto ml-2" />
        {onClose && (
          <button type="button" onClick={onClose} aria-label={ts("closeMenu")} className="grid size-9 shrink-0 place-items-center text-muted-foreground transition-colors hover:text-foreground">
            <X className="size-5" aria-hidden />
          </button>
        )}
        {onCollapse && (
          <button type="button" onClick={onCollapse} aria-label={t("collapse")} className="corners-diag corners-diag-sm -mr-1 grid size-10 shrink-0 place-items-center text-muted-foreground transition-colors hover:text-foreground focus-visible:outline-none">
            <PanelLeftClose className="size-4" aria-hidden />
          </button>
        )}
      </div>

      <button type="button" onClick={() => { onNavigate(); onSearch(); }} className="nav-link flex h-10 w-full items-center gap-2 border border-border bg-background/40 px-3 text-sm text-muted-foreground transition-colors hover:border-primary/50 hover:text-foreground">
        <Search className="ico ico-search size-4 shrink-0" aria-hidden /> <span className="truncate">{ts("searchDots")}</span>
        {modifier && (
          <span className="ml-auto flex items-center gap-1" aria-hidden>
            <Kbd>/</Kbd>
          </span>
        )}
      </button>

      </div>

      <div className="flex flex-1 flex-col gap-6 px-4 py-3">
      <nav aria-label={ts("app")} className="flex flex-col gap-1">
        {PAGES.map(({ href, id, Icon, motion }) => {
          const label = t(id);
          // A CoTrader's chat belongs to Agents, so that link stays lit there.
          const active = pathname === href || (href === "/agents" && (pathname.startsWith("/chat/") || pathname.startsWith("/agents/"))) || (href === "/demo" && pathname.startsWith("/demo/")) || (href === "/predict" && pathname.startsWith("/predict/"));
          const link = (
            <Link
              href={href}
              onClick={onNavigate}
              aria-current={active ? "page" : undefined}
              className={cn("nav-link flex h-10 min-w-0 items-center gap-3 border-l-2 px-3 text-sm font-medium transition-colors", active ? "border-primary bg-primary/10 text-primary" : "border-transparent text-muted-foreground hover:bg-secondary hover:text-foreground")}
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
              {GROUP_STARTS.has(href) && <span aria-hidden className="mx-3 my-1.5 h-px bg-border" />}
              {href === "/alerts" && hoverAlerts && pathname !== "/alerts" ? (
                <HoverAlertsPopover alerts={hoverAlerts.alerts} now={hoverAlerts.now} onSeen={hoverAlerts.onSeen} onDismiss={hoverAlerts.onDismiss} onRead={hoverAlerts.onRead} trigger={() => link} />
              ) : (
                link
              )}
            </Fragment>
          );
        })}
      </nav>

      <div className="flex flex-col">
        <button type="button" onClick={() => setSoonOpen((o) => !o)} aria-expanded={soonOpen} aria-controls="coming-soon" className="flex h-9 items-center gap-2 px-3 text-xs text-muted-foreground transition-colors hover:text-foreground">
          {t("comingSoon")} <span className="border border-border px-1.5 text-[10px] tabular-nums">{SOON.length}</span>
          <ChevronDown className={cn("ml-auto size-4 transition-transform duration-300", soonOpen && "rotate-180")} aria-hidden />
        </button>
        {/* It opens and closes by animating its height, so it moves instead of jumping. */}
        <div id="coming-soon" className={cn("grid transition-[grid-template-rows,opacity] duration-300 ease-out", soonOpen ? "grid-rows-[1fr] opacity-100" : "grid-rows-[0fr] opacity-0")} inert={!soonOpen}>
          <div className="overflow-hidden">
            {SOON.map(({ id, Icon }) => (
              <span key={id} className="flex h-9 items-center gap-3 px-3 text-sm text-muted-foreground/60">
                <Icon className="size-4 shrink-0" aria-hidden /> <span className="truncate">{t(id)}</span>
              </span>
            ))}
          </div>
        </div>
      </div>

      <div className="mt-auto flex flex-col gap-3">
        {LINKS.map(({ href, label, Icon, motion }) => (
          <a key={label} href={href} target="_blank" rel="noopener noreferrer" className="nav-link flex h-9 min-w-0 items-center gap-3 px-3 text-sm text-muted-foreground transition-colors hover:text-foreground">
            <Icon className={cn("ico size-4 shrink-0", motion)} /> <span className="truncate">{linkName(label)}</span> <ExternalLink className="ml-auto size-3.5 shrink-0 opacity-60" aria-hidden />
            <span className="sr-only">{ts("newTabSr")}</span>
          </a>
        ))}
        <button type="button" onClick={onHelp} className="flex h-9 min-w-0 items-center gap-3 px-3 text-sm text-muted-foreground transition-colors hover:text-foreground">
          <CircleHelp className="size-4 shrink-0" aria-hidden /> <span className="truncate">{ts("whatsHere")}</span>
        </button>
      </div>
      </div>

      <div className="sticky bottom-0 z-20 bg-card px-4 pb-4 pt-0">
        <span aria-hidden className={cn("pointer-events-none absolute inset-x-0 bottom-full h-8 bg-gradient-to-t from-card to-transparent transition-opacity duration-200", edge.bottom ? "opacity-0" : "opacity-100")} />
        <SidebarAccount onNavigate={onNavigate} micro={false} />
      </div>
    </div>
  );
}

/** The frame around every screen in the app: the sidebar on a wide screen, a top bar with a drawer on a narrow one, and the first-run dialog. */
/** `hasSession` is whether the browser sent a session cookie. It only decides what is drawn while the app asks who is signed in: the dashboard's shape if there is one, the sign-in screen at once if there is not, so a visitor never sees the dashboard flash. */
/** Screens that get the wide layout. */
const WIDE_SCREENS = ["/home", "/dashboard", "/movers", "/perps", "/predict", "/demo", "/token", "/wallets", "/alerts", "/calls"];

export function AppShell({ children, hasSession = true }: { children: React.ReactNode; hasSession?: boolean }) {
  const t = useTranslations("nav");
  const ts = useTranslations("shell");
  // Screens full of tables, charts and tiles use a wide screen; forms and settings keep a reading width.
  const path = usePathname();
  const wide = WIDE_SCREENS.some((p) => path.startsWith(p));
  const [drawer, setDrawer] = useState(false);
  // On a medium screen (tablet) the persistent rail is icon-only; expanding it opens an overlay
  // menu over the page (with a backdrop), the same shape as the mobile drawer but reached from the rail.
  const [overlay, setOverlay] = useState(false);
  const [welcome, setWelcome] = useState(false);
  const [searchOpen, setSearchOpen] = useState(false);
  const [searchQuery, setSearchQuery] = useState("");
  const closeDrawer = useCallback(() => setDrawer(false), []);
  // Swiping either menu to the left closes it.
  const { panel: drawerPanel, backdrop: drawerBackdrop } = useSwipeClose<HTMLDivElement, HTMLButtonElement>(drawer, closeDrawer);
  const closeOverlay = useCallback(() => setOverlay(false), []);
  const openWelcome = useCallback(() => {
    setDrawer(false);
    setOverlay(false);
    setWelcome(true);
  }, []);
  const closeWelcome = useCallback(() => setWelcome(false), []);
  const me = useMe();
  const signedIn = Boolean(me);
  const feed = useUnseenAlerts(me?.account.id ?? null);

  // The desktop sidebar width is remembered between visits. Dragging its right edge resizes it; below COLLAPSE_AT it collapses to the micro form.
  // It starts at the default width on both the server and the first client render so the two match (a different saved
  // width would otherwise make the sidebar render micro here and full on the server, a hydration mismatch that reloads).
  // The saved width is restored in useLayoutEffect below, before the browser paints, so there is no visible flash.
  const [width, setWidth] = useState<number>(DEFAULT_W);
  const micro = width <= COLLAPSE_AT;
  const dragging = useRef(false);
  // The width animates for button clicks, but not while dragging (a transition would make the edge lag the cursor).
  const [isDragging, setIsDragging] = useState(false);
  // Anchor for a smooth drag: where the pointer was and how wide the sidebar was when the drag began.
  const dragStartX = useRef(0);
  const dragStartW = useRef(0);
  // When the window is narrow the full sidebar would cramp the page, so it collapses to the micro rail regardless of the saved width.
  // It starts at 0 (cramped) on both the server and the first client render so they match; the real width is set in the effect below.
  const [viewport, setViewport] = useState<number>(0);
  const cramped = viewport < AUTO_COLLAPSE_BELOW;
  const { panel: overlayPanel, backdrop: overlayBackdrop } = useSwipeClose<HTMLDivElement, HTMLButtonElement>(cramped && overlay, closeOverlay);
  // While a menu is open over the page, the page does not scroll behind it.
  useScrollLock(drawer || (cramped && overlay));
  const microOrCramped = micro || cramped;
  // When cramped or micro the rail collapses to its micro width; the saved width is kept so widening the window restores it.
  const renderedWidth = micro || cramped ? MIN_W : width;
  // Restore the saved sidebar width and the real viewport size before the first paint, so the SSR HTML matches the
  // first client render and the sidebar then settles into its saved state without a visible jump.
  useLayoutEffect(() => {
    const saved = Number(window.localStorage.getItem(WIDTH_KEY));
    if (Number.isFinite(saved) && saved >= MIN_W && saved <= MAX_W) {
      // eslint-disable-next-line react-hooks/set-state-in-effect -- hydrating saved width before paint
      setWidth(saved);
    }
    // eslint-disable-next-line react-hooks/set-state-in-effect -- hydrating viewport size before paint
    setViewport(window.innerWidth);
  }, []);
  useEffect(() => {
    const onResize = () => setViewport(window.innerWidth);
    window.addEventListener("resize", onResize);
    return () => window.removeEventListener("resize", onResize);
  }, []);
  // The overlay is only active on cramped (medium) screens; if the window widens past the
  // threshold the overlay becomes inert automatically (gated below), so no state reset is needed.
  /** A press on the border that never moved is a click: it folds the sidebar. */
  const dragMoved = useRef(false);
  const collapseRef = useRef<() => void>(() => {});
  useEffect(() => {
    const onMove = (e: PointerEvent) => {
      if (!dragging.current) return;
      if (Math.abs(e.clientX - dragStartX.current) > 3) dragMoved.current = true;
      // Resize from the drag anchor so grabbing anywhere on the handle does not jump the edge under the cursor.
      const next = dragStartW.current + (e.clientX - dragStartX.current);
      // Below the collapse threshold the sidebar would be cramped: snap it to the micro rail instead.
      if (next < COLLAPSE_AT) setWidth(MIN_W);
      else setWidth(Math.min(MAX_W, next));
    };
    const onUp = () => {
      const click = dragging.current && !dragMoved.current;
      dragging.current = false;
      setIsDragging(false);
      document.body.style.cursor = "";
      document.body.style.userSelect = "";
      if (click) collapseRef.current();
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
    // From the collapsed rail, a grab simply expands to the default width and ends there:
    // we do not capture the pointer, so the sidebar does not keep resizing after the snap.
    // On a cramped (medium) screen the rail cannot grow inline, so a grab opens the overlay menu.
    if (cramped) { setOverlay(true); return; }
    if (microOrCramped) {
      setWidth(DEFAULT_W);
      return;
    }
    dragging.current = true;
    dragMoved.current = false;
    setIsDragging(true);
    dragStartX.current = e.clientX;
    dragStartW.current = width;
    (e.target as HTMLElement).setPointerCapture?.(e.pointerId);
    document.body.style.cursor = "col-resize";
    document.body.style.userSelect = "none";
  }, [cramped, microOrCramped, width]);
  const expandSidebar = useCallback(() => {
    // On a medium screen the rail cannot grow inline (it would cramp the page), so expanding
    // opens the full sidebar as an overlay menu over the screen with a backdrop.
    if (cramped) { setOverlay(true); return; }
    setWidth(DEFAULT_W);
  }, [cramped]);
  const collapseSidebar = useCallback(() => {
    if (cramped) { setOverlay(false); return; }
    setWidth(MIN_W);
  }, [cramped]);

  useEffect(() => {
    collapseRef.current = collapseSidebar;
  }, [collapseSidebar]);

  // "/" opens the search window, except while typing in a field or with another window open (so a "/" typed anywhere else stays a "/"). Cmd+K (Ctrl+K) opens it from
  // anywhere too, and closes it if it is open. "replay:welcome" shows the intro (Search can ask for it).
  useEffect(() => {
    if (!signedIn) return;
    const onKey = (e: KeyboardEvent) => {
      if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === "k") {
        e.preventDefault();
        setSearchQuery("");
        setSearchOpen((o) => !o);
        return;
      }
      if (e.key !== "/" || e.metaKey || e.ctrlKey || e.altKey || e.isComposing || e.defaultPrevented) return;
      const el = e.target instanceof HTMLElement ? e.target : null;
      if (el && (el.isContentEditable || el.closest("input, textarea, select, [contenteditable=''], [contenteditable='true'], [role='textbox']"))) return;
      if (document.querySelector("[role='dialog'], [role='alertdialog']")) return;
      e.preventDefault();
      setSearchQuery("");
      setSearchOpen(true);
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
  if (me === undefined) return hasSession ? <ShellSkeleton wide={wide} home={path === "/home"} /> : <SignInScreen />;

  return (
    <div className="flex min-h-dvh w-full flex-1 md:flex-row">
      {/* The frame is the sidebar's full height and does not scroll, so the drag handle on its edge is as tall as the sidebar however far the sidebar itself is scrolled. */}
      <div style={{ width: renderedWidth }} className={cn("sticky top-0 hidden h-dvh shrink-0 md:block", !isDragging && "transition-[width] duration-300 ease-[cubic-bezier(0.16,1,0.3,1)]")}>
      <aside className="h-full w-full overflow-y-auto overscroll-contain border-r border-border bg-card [scrollbar-width:none] [&::-webkit-scrollbar]:hidden">
        <SidebarBody onNavigate={closeDrawer} onHelp={openWelcome} onSearch={() => { setSearchQuery(""); setSearchOpen(true); }} unseen={feed.unseen.length} hoverAlerts={{ alerts: feed.unseen, now: feed.now, onSeen: feed.markSeen, onDismiss: feed.dismiss, onRead: feed.read }} micro={microOrCramped} onExpand={expandSidebar} onCollapse={collapseSidebar} />
      </aside>
        {/* The drag handle: a thin strip on the right edge the person can grab to resize the sidebar. */}
        <div
          onPointerDown={startDrag}
          role="separator"
          aria-orientation="vertical"
          aria-label={ts("resize")}
          aria-valuenow={width}
          aria-valuemin={COLLAPSE_AT}
          aria-valuemax={MAX_W}
          className="absolute right-0 top-0 z-30 h-full w-1 cursor-col-resize touch-none bg-transparent transition-colors hover:bg-primary/40 active:bg-primary/60"
        />
      </div>

      {/* The right sidebar takes its width out of the page (lib/rightDock sets --chat-dock). */}
      <div className="flex min-w-0 flex-1 flex-col md:pr-[var(--chat-dock,0px)] md:transition-[padding-right] md:duration-300 md:[html[data-dock-drag]_&]:transition-none md:ease-[cubic-bezier(0.16,1,0.3,1)] motion-reduce:transition-none">
        <header className="header-bar sticky top-0 z-40 flex items-center gap-3 border-b border-border px-[max(1rem,env(safe-area-inset-left))] pb-2.5 pt-[calc(env(safe-area-inset-top)+0.625rem)] md:hidden">
          <button type="button" onClick={() => setDrawer(true)} aria-label={ts("openMenu")} className="corners-diag corners-diag-sm -ml-2 grid size-10 place-items-center focus-visible:outline-none">
            <PanelLeft className="size-5" aria-hidden />
          </button>
          <Link href="/home" aria-label={ts("home")} className="bolt-hover flex items-center gap-3">
            <BrandMark size={28} className="size-7 object-contain" />
            <Wordmark className="h-5" />
          </Link>
          <DemoTag className="ml-2" />
          <div className="-mr-2 ml-auto flex items-center">
            <button type="button" onClick={() => { setSearchQuery(""); setSearchOpen(true); }} aria-label={t("search")} className="corners-diag corners-diag-sm grid size-10 place-items-center text-muted-foreground transition-colors hover:text-foreground focus-visible:outline-none">
              <Search className="size-5" aria-hidden />
            </button>
            {/* Only the docs on a phone: GitHub and X are in the menu. */}
            {LINKS.filter((l) => l.label === "Docs").map(({ href, label, Icon }) => (
              <a key={label} href={href} target="_blank" rel="noopener noreferrer" aria-label={ts("newTab", { label: ts("docs") })} className="corners-diag corners-diag-sm grid size-10 place-items-center text-muted-foreground transition-colors hover:text-foreground focus-visible:outline-none">
                <Icon className="size-5" />
              </a>
            ))}
            {/* The bell is the last icon: the one nearest the edge, where a thumb reaches. */}
            <AlertsBell alerts={feed.unseen} now={feed.now} onSeen={feed.markSeen} onDismiss={feed.dismiss} onRead={feed.read} />
          </div>
        </header>

        <main className={cn("stagger-in mx-auto w-full flex-1", wide ? "max-w-screen-2xl" : "max-w-5xl", "px-[max(1rem,env(safe-area-inset-left))] py-6 pr-[max(1rem,env(safe-area-inset-right))] pb-20 sm:px-8 sm:py-10 sm:pb-24")}>{children}</main>
      </div>

      {/* The drawer is always there and slides in and out (and the dimming fades), so it moves instead of appearing. While shut it cannot be reached by keyboard or screen reader. */}
      <div className={cn("fixed inset-0 z-50 md:hidden", drawer ? "pointer-events-auto" : "pointer-events-none")} inert={!drawer} aria-hidden={!drawer}>
        {/* The dimmed backdrop is not pressed in like a button: it fills the screen, and shrinking it shows the page's edges behind it. */}
        <button ref={drawerBackdrop} type="button" aria-label={ts("closeMenu")} onClick={closeDrawer} className={cn("no-press absolute inset-0 touch-none bg-black/70 transition-opacity duration-300", drawer ? "opacity-100" : "opacity-0")} />
        <div ref={drawerPanel} className={cn("relative h-full w-72 max-w-[85vw] touch-pan-y overflow-y-auto overscroll-contain border-r border-border bg-card [scrollbar-width:none] transition-transform [&::-webkit-scrollbar]:hidden duration-300 ease-[cubic-bezier(0.16,1,0.3,1)]", drawer ? "translate-x-0" : "-translate-x-full")}>
          <SidebarBody onNavigate={closeDrawer} onClose={closeDrawer} onHelp={openWelcome} onSearch={() => { setSearchQuery(""); setSearchOpen(true); }} unseen={feed.unseen.length} micro={false} onExpand={expandSidebar} />
        </div>
      </div>

      {/* On a medium screen (tablet) the rail stays icon-only and expanding it opens this overlay menu
          over the page — the same panel as the mobile drawer, but reached from the rail's expand button.
          Gated on `cramped && overlay` so widening the window past the threshold hides it at once. */}
      <div className={cn("fixed inset-0 z-50 hidden md:block", cramped && overlay ? "pointer-events-auto" : "pointer-events-none")} inert={!(cramped && overlay)} aria-hidden={!(cramped && overlay)}>
        <button ref={overlayBackdrop} type="button" aria-label={ts("closeMenu")} onClick={closeOverlay} className={cn("no-press absolute inset-0 touch-none bg-black/70 transition-opacity duration-300", cramped && overlay ? "opacity-100" : "opacity-0")} />
        <div ref={overlayPanel} className={cn("relative h-full w-72 max-w-[85vw] touch-pan-y overflow-y-auto overscroll-contain border-r border-border bg-card [scrollbar-width:none] transition-transform [&::-webkit-scrollbar]:hidden duration-300 ease-[cubic-bezier(0.16,1,0.3,1)]", cramped && overlay ? "translate-x-0" : "-translate-x-full")}>
          <SidebarBody onNavigate={closeOverlay} onClose={closeOverlay} onHelp={openWelcome} onSearch={() => { setSearchQuery(""); setSearchOpen(true); }} unseen={feed.unseen.length} micro={false} onExpand={expandSidebar} />
        </div>
      </div>

      <AgentChat />
      <CreateAgent />
      <DemoConfirm />
      <PaperTradeHost />
      <DemoAlertsHost />
      <PerpAlertsHost />
      <PredictAlertsHost />
      <PerpTradeHost />
      <StrikeTradeHost />
      <CopyChangeHost />
      <PredictTradeHost />
      <CopyReviewHost />
      <SyncOnOpen />
      <ToastHost />
      <SearchDialog open={searchOpen} onOpenChange={setSearchOpen} initialQuery={searchQuery} />
      <WelcomeDialog open={welcome} onClose={closeWelcome} onAutoOpen={openWelcome} />
    </div>
  );
}
