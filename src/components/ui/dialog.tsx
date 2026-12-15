"use client"

import { useTranslations } from "next-intl";
import * as React from "react"
import { Dialog as DialogPrimitive } from "radix-ui"
import { XIcon } from "lucide-react"
import { cn } from "@/lib/utils"
import { useScrollLock } from "@/components/useScrollLock"

const Dialog = DialogPrimitive.Root
const DialogTrigger = DialogPrimitive.Trigger
const DialogClose = DialogPrimitive.Close

/**
 * Keeps the scrolling wrapper as tall as what is inside it, set in pixels, so a change in height (another step, an error appearing, a longer sentence) can ease
 * instead of jumping. The first height is set without a transition, since there is nothing to ease from.
 */
function useEasedHeight() {
  // A callback ref: the content mounts only when the dialog opens, so the observer starts then, on the element itself, and stops when it goes.
  const stop = React.useRef<(() => void) | null>(null)
  return React.useCallback((i: HTMLDivElement | null) => {
    stop.current?.()
    stop.current = null
    const o = i?.parentElement
    if (!i || !o) return
    let first = true
    const fit = () => {
      const cs = getComputedStyle(o)
      const h = i.offsetHeight + parseFloat(cs.paddingTop) + parseFloat(cs.paddingBottom)
      if (first) {
        o.style.transition = "none"
        o.style.height = `${h}px`
        void o.offsetHeight
        o.style.transition = ""
        first = false
      } else o.style.height = `${h}px`
    }
    fit()
    const ro = new ResizeObserver(fit)
    ro.observe(i)
    stop.current = () => ro.disconnect()
  }, [])
}

/** Holds the page still for as long as it is on the screen. It goes inside the dialog's content, which exists only while the dialog is open: DialogContent itself is rendered (closed) wherever a dialog is, so the hold must not be taken there. */
function ScrollLock() {
  useScrollLock(true)
  return null
}

function DialogContent({ className, children, footer, header, ...props }: React.ComponentProps<typeof DialogPrimitive.Content> & { /** What stays pinned at the top while the rest scrolls, with a line under it and a fade of what scrolls beneath. */ header?: React.ReactNode; /** Actions that stay pinned at the bottom while the rest scrolls: a line above them and a fade of what scrolls beneath. */ footer?: React.ReactNode }) {
  const cm = useTranslations("common");
  const inner = useEasedHeight()
  // Whether the scrolling part has more above or below it: the fade under the pinned header and above the pinned footer shows only then.
  const [more, setMore] = React.useState({ up: false, down: false })
  const scrolled = React.useCallback((el: HTMLDivElement | null) => {
    if (!el) return
    const read = () => {
      const up = el.scrollTop > 1
      const down = el.scrollTop + el.clientHeight < el.scrollHeight - 1
      setMore((m) => (m.up === up && m.down === down ? m : { up, down }))
    }
    el.addEventListener("scroll", read, { passive: true })
    const ro = new ResizeObserver(read)
    ro.observe(el)
    if (el.firstElementChild) ro.observe(el.firstElementChild)
    read()
  }, [])
  // With a pinned header the close button sits in it, centred on the row of the header rather than at the box's corner.
  const closeButton = (position: string) => (
    <DialogPrimitive.Close className={cn(position, "text-muted-foreground hover:text-foreground focus-visible:outline-2 focus-visible:outline-ring")} aria-label={cm("close")}>
      <XIcon className="size-4" />
    </DialogPrimitive.Close>
  )
  return (
    <DialogPrimitive.Portal>
      <DialogPrimitive.Overlay className="fixed inset-0 z-[80] overscroll-contain bg-background/80 backdrop-blur-sm data-[state=open]:animate-in data-[state=open]:fade-in-0 data-[state=closed]:animate-out data-[state=closed]:fade-out-0" />
      <DialogPrimitive.Content
        data-slot="dialog-content"
        className={cn(
          "cut-dialog fixed top-[calc(50%+(env(safe-area-inset-top)-env(safe-area-inset-bottom))/2)] left-1/2 z-[81] data-[state=open]:animate-in data-[state=open]:fade-in-0 data-[state=open]:zoom-in-95 data-[state=open]:duration-200 data-[state=closed]:animate-out data-[state=closed]:fade-out-0 data-[state=closed]:zoom-out-95 data-[state=closed]:duration-150 flex max-h-[calc(100dvh-2rem-env(safe-area-inset-top)-env(safe-area-inset-bottom))] w-[calc(100%-2rem)] max-w-md transition-[max-width,width] duration-200 ease-out motion-reduce:transition-none -translate-x-1/2 -translate-y-1/2 flex-col gap-4 border border-border bg-card p-5 outline-none sm:p-6",
          className,
        )}
        {...props}
      >
        {/* While a dialog is open the page behind stays still: a short one cannot scroll itself, so the wheel would otherwise move the page under it. */}
        <ScrollLock />
        {/* The box keeps its own corners and edge (drawn by layers on the box itself, which must not scroll); a tall dialog scrolls inside it (by wheel, touch or keys; the
            bar itself is hidden), with the close button staying put. The padding (taken back by the negative margin, so nothing moves) is room
            for what is drawn outside a button's box: the edge of a cut-corner button is one pixel outside it, and its hover glow reaches about 20 pixels, and both
            would be cut off hard at the wrapper's edge. It matches the box's own padding, so the wrapper reaches the box's edge and no further. */}
        {header && (
          // Inside the box's padding, so the edge and cut corners drawn behind it are never covered.
          <div className="relative z-10 -mb-4 pb-5 pr-8 sm:pb-6">
            <div aria-hidden className="pointer-events-none absolute -inset-x-5 bottom-0 h-px bg-border sm:-inset-x-6" />
            {header}
            {closeButton("absolute top-0 right-0 bottom-5 flex items-center p-1 sm:bottom-6")}
            <div aria-hidden className={cn("pointer-events-none absolute inset-x-0 top-full h-5 bg-gradient-to-b from-card to-transparent transition-opacity duration-200", more.up ? "opacity-100" : "opacity-0")} />
          </div>
        )}
        {/* Its height follows what is inside (useEasedHeight), so the dialog grows and shrinks smoothly rather than jumping. */}
        <div ref={scrolled} className={cn("-m-5 flex min-h-0 flex-col gap-[inherit] overflow-x-hidden overflow-y-auto overscroll-contain p-5 transition-[height] duration-200 ease-out motion-reduce:transition-none sm:-m-6 sm:p-6 [scrollbar-width:none] [&::-webkit-scrollbar]:hidden", header && "mt-0 pt-5 sm:mt-0 sm:pt-6", footer && "mb-0 pb-5 sm:mb-0 sm:pb-6")}>
          <div ref={inner} className="flex shrink-0 flex-col gap-[inherit]">{children}</div>
        </div>
        {footer && (
          <div className="relative z-10 flex flex-wrap items-center justify-end gap-3 -mt-4 pt-5 sm:pt-6">
            <div aria-hidden className="pointer-events-none absolute -inset-x-5 top-0 h-px bg-border sm:-inset-x-6" />
            <div aria-hidden className={cn("pointer-events-none absolute inset-x-0 bottom-full h-5 bg-gradient-to-t from-card to-transparent transition-opacity duration-200", more.down ? "opacity-100" : "opacity-0")} />
            {footer}
          </div>
        )}
        {!header && closeButton("absolute top-4 right-4 p-1")}
      </DialogPrimitive.Content>
    </DialogPrimitive.Portal>
  )
}

function DialogTitle({ className, ...props }: React.ComponentProps<typeof DialogPrimitive.Title>) {
  return <DialogPrimitive.Title className={cn("text-lg font-bold tracking-tight", className)} {...props} />
}

function DialogDescription({ className, ...props }: React.ComponentProps<typeof DialogPrimitive.Description>) {
  return <DialogPrimitive.Description className={cn("text-sm text-muted-foreground", className)} {...props} />
}

export { Dialog, DialogTrigger, DialogClose, DialogContent, DialogTitle, DialogDescription }
