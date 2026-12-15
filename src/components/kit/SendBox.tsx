"use client";

import { ArrowUpRight } from "lucide-react";
import type { KeyboardEventHandler, ReactNode, Ref } from "react";
import { MarkLoader } from "@/components/MarkLoader";
import { Button } from "@/components/ui/button";
import { cn } from "@/lib/utils";

/**
 * The box a message is written in, as on the Altar: cut at the top left and bottom right, its rim lit by the comet when pointed at or focused, the text fading
 * out before the button, and the send button inside it, filled until pointed at, when it turns to an outline with the fill drawn back from a diagonal. While
 * `busy` the arrow turns into the loader and the label folds away. Whoever holds the form handles its submit.
 */
export function SendBox({
  value,
  onChange,
  onKeyDown,
  placeholder,
  label,
  busy = false,
  disabled,
  toggle,
  inputRef,
  autoFocus,
  compact = false,
  className,
}: {
  value: string;
  onChange: (value: string) => void;
  onKeyDown?: KeyboardEventHandler<HTMLInputElement>;
  placeholder: string;
  /** The send button's name: its label, and what it is called to a screen reader. */
  label: string;
  busy?: boolean;
  disabled: boolean;
  /** What sits beside the button (the fast mode switch). */
  toggle?: ReactNode;
  inputRef?: Ref<HTMLInputElement>;
  autoFocus?: boolean;
  /** For a narrow window: the label shows at every width, not only from `sm` up. */
  compact?: boolean;
  className?: string;
}) {
  return (
    <div className={cn("cut-tl cut-corners relative min-w-0 flex-1", className)}>
      <input
        ref={inputRef}
        value={value}
        onChange={(e) => onChange(e.target.value)}
        onKeyDown={onKeyDown}
        placeholder={placeholder}
        aria-label={placeholder}
        maxLength={2000}
        autoFocus={autoFocus}
        className={cn(
          "h-14 w-full bg-transparent pl-4 text-base outline-none placeholder:text-muted-foreground pr-(--pr) [mask-image:linear-gradient(to_right,transparent,#000_1rem,#000_calc(100%-var(--pr)-1.25rem),transparent_calc(100%-var(--pr)))]",
          compact ? "[--pr:8.25rem]" : "[--pr:6rem] sm:[--pr:10.5rem]",
        )}
      />
      {toggle && (
        <div className={cn("absolute inset-y-0 w-10 transition-[right] duration-300 ease-out motion-reduce:transition-none", busy ? "right-[3.25rem]" : compact ? "right-[5.75rem]" : "right-[3.25rem] sm:right-[7.5rem]")}>{toggle}</div>
      )}
      <Button
        type="submit"
        disabled={disabled}
        aria-label={label}
        className={cn(
          "group cut-both cut-nested absolute top-2 right-2 h-10 gap-0 rounded-none border-0 bg-primary p-0 text-sm font-bold text-primary-foreground transition-[width] duration-300 ease-out hover:bg-primary disabled:opacity-40 motion-reduce:transition-none",
          busy ? "w-10 disabled:opacity-100" : compact ? "w-[5.25rem]" : "w-10 sm:w-28",
        )}
      >
        <span aria-hidden className="absolute inset-px bg-[linear-gradient(135deg,var(--card)_0_50%,transparent_50%)] bg-[length:250%_250%] bg-[position:100%_100%] bg-no-repeat transition-[background-position] duration-400 ease-out [clip-path:polygon(calc(8px_-_0.41px)_0,100%_0,100%_calc(100%_-_8px_+_0.41px),calc(100%_-_8px_+_0.41px)_100%,0_100%,0_calc(8px_-_0.41px))] group-hover:bg-[position:0_0] group-focus-visible:bg-[position:0_0] group-disabled:hidden motion-reduce:transition-none" />
        <span className="relative grid size-5 place-items-center">
          <ArrowUpRight className={cn("absolute size-5 transition-[opacity,transform,color] duration-300 group-hover:text-primary group-focus-visible:text-primary group-disabled:text-primary-foreground motion-reduce:transition-none", busy ? "scale-50 rotate-90 opacity-0" : "scale-100 opacity-100")} aria-hidden />
          <MarkLoader className={cn("absolute size-5 transition-[opacity,transform,color] duration-300 group-hover:text-primary motion-reduce:transition-none", busy ? "scale-100 opacity-100" : "scale-50 opacity-0")} />
        </span>
        <span
          className={cn(
            "relative overflow-hidden text-primary-foreground whitespace-nowrap transition-[max-width,opacity,color,padding] duration-300 ease-out group-hover:text-primary group-focus-visible:text-primary group-disabled:text-primary-foreground motion-reduce:transition-none",
            compact ? "inline-block" : "hidden sm:inline-block",
            busy ? "max-w-0 pl-0 opacity-0" : "max-w-20 pl-2 opacity-100",
          )}
        >
          {label}
        </span>
      </Button>
    </div>
  );
}
