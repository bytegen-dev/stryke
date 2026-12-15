import { useTranslations } from "next-intl";
import { MarkLoader } from "@/components/MarkLoader";
import { Skeleton } from "@/components/ui/skeleton";
import { cn } from "@/lib/utils";

/**
 * What each screen looks like before its data arrives: the same boxes in the same places, drawn as grey blocks, so nothing jumps when the real thing replaces them.
 * They are shaped like the real components (StatTile, Section, PositionRows, the wallet card). Nothing here says "Loading": the page just fills in.
 */

function Status({ children, className }: { children: React.ReactNode; className?: string }) {
  const cm = useTranslations("common");
  return (
    <div role="status" aria-busy="true" className={className}>
      <span className="sr-only">{cm("loading")}</span>
      {children}
    </div>
  );
}

/** A chart that is still loading: a grey block the size of the chart with the loading mark in the middle of it. `className` sizes it (or lays it over the chart). */
export function ChartLoading({ className }: { className?: string }) {
  const t = useTranslations("perps");
  return (
    <div role="status" aria-label={t("loadingChart")} className={cn("relative", className)}>
      <Skeleton className="size-full" />
      <MarkLoader className="absolute left-1/2 top-1/2 size-12 -translate-x-1/2 -translate-y-1/2 text-brand/70" />
    </div>
  );
}

/** One StatTile: a label with its icon, the number, and a small line under it. */
export function TileSkeleton() {
  return (
    <div className="flex flex-col gap-3 border border-border bg-secondary p-4">
      <div className="flex items-center gap-2">
        <Skeleton className="size-4" />
        <Skeleton className="h-3 w-24" />
      </div>
      <Skeleton className="h-8 w-28" />
      <Skeleton className="h-3 w-20" />
    </div>
  );
}

export function TilesSkeleton({ count = 4, className }: { count?: number; className?: string }) {
  return (
    <div className={cn("grid auto-rows-fr grid-cols-2 gap-3 lg:grid-cols-4", className)}>
      {Array.from({ length: count }, (_, i) => (
        <TileSkeleton key={i} />
      ))}
    </div>
  );
}

/** Rows like PositionRows and the alert list: a square picture, two lines, and a figure on the right. */
export function RowsSkeleton({ rows = 3, className }: { rows?: number; className?: string }) {
  return (
    <ul className={className}>
      {Array.from({ length: rows }, (_, i) => (
        <li key={i} className="flex items-center gap-4 border-b border-border/60 py-3.5 last:border-b-0">
          <Skeleton className="size-9 shrink-0" />
          <div className="flex min-w-0 flex-1 flex-col gap-2">
            <Skeleton className="h-4 w-1/3" />
            <Skeleton className="h-3 w-2/3" />
          </div>
          <div className="flex flex-col items-end gap-2">
            <Skeleton className="h-4 w-16" />
            <Skeleton className="h-5 w-12" />
          </div>
        </li>
      ))}
    </ul>
  );
}

/** The rows of the top traders list (PerpTraders), as it draws them: a rank, a picture and two lines, the profit with its gain pill, the three-dot button, ten to a page, then the page footer. */
export function TraderRowsSkeleton({ rows = 10 }: { rows?: number }) {
  return (
    <>
      <ul>
        {Array.from({ length: rows }, (_, i) => (
          <li key={i} className="flex flex-wrap items-center gap-x-3 gap-y-2 border-b border-border/60 px-3 py-3 last:border-b-0 sm:gap-x-4 sm:px-4">
            <Skeleton className="hidden h-3 w-6 shrink-0 sm:block" />
            <div className="flex min-w-0 flex-1 basis-0 items-center gap-3 sm:basis-40 sm:gap-4">
              <Skeleton className="size-9 shrink-0" />
              <div className="flex min-w-0 flex-1 flex-col gap-2">
                <Skeleton className="h-4 w-1/2" />
                <Skeleton className="h-3 w-2/3" />
              </div>
            </div>
            <div className="order-last flex basis-full items-center justify-between gap-3 pl-12 sm:order-none sm:basis-auto sm:justify-start sm:pl-0">
              <div className="flex flex-col gap-2 sm:items-end">
                <Skeleton className="h-4 w-20" />
                <Skeleton className="h-3 w-12" />
              </div>
              <Skeleton className="h-5 w-14" />
            </div>
            <Skeleton className="size-9 shrink-0" />
          </li>
        ))}
      </ul>
      <div className="flex items-center justify-between gap-3 border-t border-border px-4 py-2">
        <Skeleton className="h-9 w-16" />
        <Skeleton className="h-3 w-20" />
        <Skeleton className="h-9 w-16" />
      </div>
    </>
  );
}

/** The whole top traders box (PerpTraders): its taller header with the two selectors at the right, then the rows. */
export function TradersSkeleton({ className }: { className?: string }) {
  return (
    <div className={cn("flex flex-col border border-border bg-secondary", className)}>
      <div className="flex min-h-16 flex-wrap items-center justify-between gap-3 border-b border-border px-4 py-3">
        <div className="flex items-center gap-2">
          <Skeleton className="size-4" />
          <Skeleton className="h-4 w-28" />
          <Skeleton className="size-4" />
        </div>
        <div className="flex flex-wrap items-center gap-2 sm:justify-end">
          <Skeleton className="h-8 w-48" />
          <Skeleton className="h-8 w-28" />
        </div>
      </div>
      <TraderRowsSkeleton />
    </div>
  );
}

/** A Section: a titled header, then rows. */
export function SectionSkeleton({ rows = 3, titleWidth = "w-32", className }: { rows?: number; titleWidth?: string; className?: string }) {
  return (
    <div className={cn("flex flex-col border border-border bg-secondary", className)}>
      <div className="flex items-center gap-2 border-b border-border px-4 py-3.5">
        <Skeleton className="size-4" />
        <Skeleton className={cn("h-4", titleWidth)} />
      </div>
      <RowsSkeleton rows={rows} className="px-4" />
    </div>
  );
}

/** The chart box: its range tabs and a plot area as tall as the real chart. */
export function ChartSkeleton({ className }: { className?: string }) {
  return (
    <div className={cn("flex flex-col gap-3", className)}>
      <div className="flex gap-2">
        {Array.from({ length: 4 }, (_, i) => (
          <Skeleton key={i} className="h-8 w-12" />
        ))}
      </div>
      <Skeleton className="h-72 w-full" />
    </div>
  );
}

export function OverviewSkeleton() {
  return (
    <Status className="flex flex-col gap-6">
      <TilesSkeleton />
      <div className="flex flex-col border border-border bg-secondary">
        <div className="flex items-center gap-2 border-b border-border px-4 py-3.5">
          <Skeleton className="size-4" />
          <Skeleton className="h-4 w-36" />
        </div>
        <div className="grid lg:grid-cols-[minmax(0,1.6fr)_minmax(0,1fr)]">
          <div className="flex flex-col">
            <div className="p-4">
              <Skeleton className="h-[240px] w-full" />
            </div>
            <div className="grid grid-cols-2 gap-px border-t border-border bg-border/60 sm:grid-cols-4">
              {Array.from({ length: 4 }, (_, i) => (
                <div key={i} className="flex flex-col gap-1 bg-secondary px-4 py-3">
                  <Skeleton className="h-3 w-16" />
                  <Skeleton className="h-5 w-20" />
                </div>
              ))}
            </div>
          </div>
          <RowsSkeleton rows={4} className="border-t border-border px-4 lg:border-l lg:border-t-0" />
        </div>
      </div>
      <div className="grid gap-6 lg:grid-cols-[1.2fr_1fr]">
        <SectionSkeleton rows={3} />
        <div className="flex flex-col gap-6">
          <SectionSkeleton rows={2} titleWidth="w-28" />
          <SectionSkeleton rows={2} titleWidth="w-40" />
        </div>
      </div>
      <SectionSkeleton rows={2} titleWidth="w-36" />
    </Status>
  );
}

/** The Watch screen: the count and the add button, then a wallet card with its numbers and rules. */
export function WatchSkeleton() {
  return (
    <Status className="flex flex-col gap-6">
      <div className="flex items-center justify-between">
        <Skeleton className="h-4 w-28" />
        <Skeleton className="h-10 w-36" />
      </div>
      <div className="flex flex-col gap-6 border border-border bg-card p-5 sm:p-6">
        <div className="flex items-center gap-4">
          <Skeleton className="size-[52px] shrink-0" />
          <div className="flex flex-col gap-2">
            <Skeleton className="h-6 w-40" />
            <Skeleton className="h-3 w-52" />
          </div>
        </div>
        <TilesSkeleton />
        <RowsSkeleton rows={3} />
      </div>
    </Status>
  );
}

/** The Agent screen: the character box (name, three tones, a note, save) and the chat box. */
export function AgentSkeleton() {
  return (
    <Status className="flex max-w-3xl flex-col gap-6">
      <div className="flex flex-col gap-5 border border-border bg-secondary p-4">
        <Skeleton className="h-4 w-32" />
        <Skeleton className="h-11 w-full sm:w-72" />
        <div className="grid gap-2 sm:grid-cols-3">
          <Skeleton className="h-16" />
          <Skeleton className="h-16" />
          <Skeleton className="h-16" />
        </div>
        <Skeleton className="h-24 w-full" />
        <Skeleton className="h-11 w-28" />
      </div>
      <SectionSkeleton rows={1} />
    </Status>
  );
}

/** The Trades screen: a tab bar and rows of positions or trades. */
export function TradesSkeleton() {
  return (
    <Status className="flex flex-col gap-6">
      <div className="flex flex-col gap-2 border border-border bg-card p-5 sm:p-6">
        <div className="flex gap-6 border-b border-border pb-3">
          <Skeleton className="h-5 w-32" />
          <Skeleton className="h-5 w-20" />
        </div>
        <RowsSkeleton rows={5} />
      </div>
    </Status>
  );
}

export function AlertsSkeleton() {
  return (
    <Status className="flex flex-col gap-6">
      <SectionSkeleton rows={4} titleWidth="w-24" />
    </Status>
  );
}

export function JournalSkeleton() {
  return (
    <Status className="flex flex-col gap-6">
      <TilesSkeleton />
      <SectionSkeleton rows={4} titleWidth="w-28" />
    </Status>
  );
}

export function AccountSkeleton() {
  return (
    <Status className="flex max-w-2xl flex-col gap-6 border border-border bg-card p-5 sm:p-6">
      <div className="flex items-center gap-4">
        <Skeleton className="size-16 shrink-0" />
        <div className="flex flex-col gap-2">
          <Skeleton className="h-7 w-40" />
          <Skeleton className="h-3 w-36" />
        </div>
      </div>
      <div className="flex flex-col divide-y divide-border/60 border-y border-border/60">
        {Array.from({ length: 3 }, (_, i) => (
          <div key={i} className="flex items-center justify-between py-4">
            <Skeleton className="h-3 w-24" />
            <Skeleton className="h-4 w-40" />
          </div>
        ))}
      </div>
      <Skeleton className="h-4 w-20" />
    </Status>
  );
}

/** A token page: its picture, name and price, the chart, and the number tiles. */
export function TokenSkeleton() {
  return (
    <Status className="flex flex-col gap-6">
      <Skeleton className="h-4 w-16" />
      <div className="flex items-center justify-between gap-4">
        <div className="flex items-center gap-4">
          <Skeleton className="size-14 shrink-0" />
          <div className="flex flex-col gap-2">
            <Skeleton className="h-7 w-44" />
            <Skeleton className="h-3 w-32" />
          </div>
        </div>
        <div className="flex flex-col items-end gap-2">
          <Skeleton className="h-8 w-28" />
          <Skeleton className="h-5 w-20" />
        </div>
      </div>
      <div className="border border-border bg-secondary p-4">
        <ChartSkeleton />
      </div>
      <TilesSkeleton />
    </Status>
  );
}

/** The whole app frame before we know who is signed in: the sidebar's shape on a wide screen, the top bar on a narrow one, and the page area. */
export function ShellSkeleton({ wide = false, home = false }: { /** Match the page area's width to the wide screens (Overview, Trades and the like). */ wide?: boolean; /** The page area is the home screen's: the circle and the question box. */ home?: boolean }) {
  return (
    <Status className="flex min-h-dvh w-full flex-1 md:flex-row">
      <aside className="hidden h-dvh w-64 shrink-0 flex-col gap-6 border-r border-border bg-card p-4 md:flex">
        <div className="flex items-center gap-3 px-1">
          <Skeleton className="size-8" />
          <Skeleton className="h-6 w-24" />
        </div>
        <div className="flex flex-col gap-2">
          {Array.from({ length: 7 }, (_, i) => (
            <Skeleton key={i} className="h-10 w-full" />
          ))}
        </div>
        <Skeleton className="mt-auto h-14 w-full" />
      </aside>
      <div className="flex min-w-0 flex-1 flex-col">
        <header className="flex items-center gap-3 border-b border-border px-4 py-2.5 md:hidden">
          <Skeleton className="size-9" />
          <Skeleton className="size-7" />
          <Skeleton className="h-6 w-20" />
        </header>
        <main className={cn("mx-auto flex w-full flex-1 flex-col gap-8 px-4 py-6 sm:px-8 sm:py-10", wide ? "max-w-screen-2xl" : "max-w-5xl")}>
          {home ? (
            <HomeSkeleton />
          ) : (
            <>
              <div className="flex flex-col gap-3">
                <Skeleton className="h-9 w-48" />
                <Skeleton className="h-4 w-80 max-w-full" />
              </div>
              <TilesSkeleton />
              <SectionSkeleton rows={3} />
            </>
          )}
        </main>
      </div>
    </Status>
  );
}

/** The Paper trading screen: four tiles (balance, positions, P&L and trending), then the positions box with its title and rows. */
export function PaperSkeleton() {
  return (
    <Status className="flex flex-col gap-6">
      <TilesSkeleton count={4} />
      <SectionSkeleton rows={3} titleWidth="w-24" />
    </Status>
  );
}

/**
 * Perps: the search bar with its options button, four tiles, the trades box, then the top traders box beside the hot markets box. The demo's search bar is the screen's own (above
 * its panel, already there while the panel waits), so its panel asks for the skeleton `without` it; the live panel draws its own bar and keeps it.
 */
export function PerpsSkeleton({ search = true }: { search?: boolean }) {
  return (
    <Status className="flex flex-col gap-6">
      {search && (
        <div className="flex items-center justify-between gap-3">
          <Skeleton className="h-10 min-w-0 flex-1 sm:max-w-sm" />
          <Skeleton className="size-10 shrink-0 sm:w-28" />
        </div>
      )}
      <TilesSkeleton count={4} />
      <SectionSkeleton rows={3} titleWidth="w-28" />
      <div className="grid gap-0 lg:grid-cols-[minmax(0,1fr)_minmax(0,24rem)]">
        <TradersSkeleton className="lg:border-r-0" />
        <SectionSkeleton rows={5} titleWidth="w-28" />
      </div>
    </Status>
  );
}

/** Predict: the tabs, the search bar with its categories, then a grid of market cards. */
export function PredictSkeleton() {
  return (
    <Status className="flex flex-col gap-8">
      <div className="flex flex-col gap-3">
        <Skeleton className="h-10 w-48" />
        <Skeleton className="h-4 w-full max-w-md" />
      </div>
      <Skeleton className="h-11 w-56" />
      <div className="flex items-center justify-between gap-3">
        <Skeleton className="h-10 min-w-0 flex-1 sm:max-w-sm" />
        <Skeleton className="h-10 w-48" />
      </div>
      <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 xl:grid-cols-3">
        {Array.from({ length: 6 }, (_, i) => <Skeleton key={i} className="h-40" />)}
      </div>
    </Status>
  );
}

/** One market: the question and its odds bar, then the chart with three tiles beside the trade box. */
export function MarketSkeleton() {
  return (
    <Status className="flex flex-col gap-6">
      <Skeleton className="h-5 w-32" />
      <div className="flex flex-col gap-3">
        <Skeleton className="h-6 w-28" />
        <Skeleton className="h-9 w-full max-w-xl" />
        <Skeleton className="h-6 w-full max-w-xl" />
      </div>
      <div className="grid gap-6 lg:grid-cols-[minmax(0,1fr)_minmax(0,22rem)]">
        <div className="flex flex-col gap-6">
          <ChartSkeleton />
          <TilesSkeleton count={3} />
        </div>
        <SectionSkeleton rows={5} titleWidth="w-20" />
      </div>
    </Status>
  );
}

/** The Research screen: title, the four tabs, then a row of tiles over a table. */
export function ResearchSkeleton() {
  return (
    <Status className="flex flex-col gap-8">
      <div className="flex flex-col gap-3">
        <Skeleton className="h-10 w-48" />
        <Skeleton className="h-4 w-full max-w-md" />
      </div>
      <Skeleton className="h-9 w-full max-w-md" />
      <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
        {Array.from({ length: 4 }, (_, i) => <Skeleton key={i} className="h-28" />)}
      </div>
      <Skeleton className="h-72" />
    </Status>
  );
}

/** The home screen while it waits: the circle, the box to speak in, and the column beside it. */
export function HomeSkeleton() {
  // Where the circle's five places are, as parts of its width and height.
  const spots = [[25, 16], [75, 16], [90, 63], [50, 92], [10, 63]];
  return (
    <div role="status" aria-busy="true" aria-label="Loading" className="flex min-h-[calc(100dvh-11rem)] flex-col items-center justify-center gap-6 pt-6 md:min-h-[calc(100dvh-8.5rem)] md:pt-8">
      {/* The circle as it will be: two rings, the star, the CoTrader in the middle and the others at its points. */}
      <div className="relative aspect-square w-[min(100%,26rem,52dvh)] min-w-[17rem]">
        <div className="absolute inset-0 rounded-full border border-border" />
        <div className="absolute inset-[8%] animate-pulse rounded-full border-2 border-border motion-reduce:animate-none" />
        <svg viewBox="0 0 100 100" aria-hidden className="absolute inset-0 size-full text-border">
          <polygon points="25,16 50,92 75,16 10,63 90,63" fill="none" stroke="currentColor" strokeWidth="0.4" />
        </svg>
        <Skeleton className="absolute top-1/2 left-1/2 size-28 -translate-1/2" />
        {spots.map(([x, y]) => (
          <Skeleton key={`${x}-${y}`} className="absolute size-10 -translate-1/2" style={{ left: `${x}%`, top: `${y}%` }} />
        ))}
      </div>
      <div className="flex flex-col items-center gap-3">
        <Skeleton className="h-9 w-64 max-w-full" />
        <Skeleton className="h-4 w-72 max-w-full" />
      </div>
      <div className="flex w-full max-w-2xl">
        <Skeleton className="h-14 flex-1" />
        <Skeleton className="h-14 w-16 bg-primary/25" />
      </div>
      <div className="flex w-full max-w-2xl gap-2 overflow-hidden sm:justify-center">
        <Skeleton className="h-9 w-48 shrink-0" />
        <Skeleton className="h-9 w-56 shrink-0" />
        <Skeleton className="h-9 w-48 shrink-0" />
      </div>
    </div>
  );
}
