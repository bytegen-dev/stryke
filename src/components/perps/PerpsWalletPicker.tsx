"use client";

import { Check, ChevronDown } from "lucide-react";
import { useTranslations } from "next-intl";
import { useState } from "react";
import { WalletAvatar } from "@/components/kit/WalletAvatar";
import { Popover, PopoverContent, PopoverTrigger } from "@/components/ui/popover";
import { shortMint } from "@/lib/format.ts";
import { cn } from "@/lib/utils";
import { privyWalletName } from "@/lib/watch/name.ts";

/**
 * Which EVM wallet paper perps are traded with. Each wallet has its own paper perps account, and signs every order placed from it. Named as the Account screen names
 * them. Shows nothing for a login with no EVM wallet.
 */
export function PerpsWalletPicker({ wallet, wallets, onChoose, className, label: givenLabel, note: givenNote, nameOf: givenName, footer, hideAddress }: { wallet: string | null; wallets: string[]; onChoose: (wallet: string) => void; className?: string; /** The picker's name for screen readers. */ label?: string; /** The line above the list. */ note?: string; /** What to call each wallet, where it is not an EVM one. */ nameOf?: (wallet: string) => string; /** Leaves the address off the closed button (it is still in the list). */ hideAddress?: boolean; /** Something under the list, such as a link to add another wallet. */ footer?: React.ReactNode }) {
  const t = useTranslations("perps");
  const label = givenLabel ?? t("paperWallet");
  const note = givenNote ?? t("paperWalletNote");
  const [open, setOpen] = useState(false);
  if (!wallet || wallets.length === 0) return null;
  const nameOf = givenName ?? ((w: string) => privyWalletName("EVM", wallets.indexOf(w) + 1));
  /** `short` is the closed button on a phone, where the address is left off to leave room beside it. */
  const face = (w: string, short = false) => (
    <>
      <WalletAvatar address={w} size={20} className="shrink-0" />
      <span className="min-w-0 truncate">{nameOf(w)}</span>
      <span className={cn("shrink-0 text-xs font-normal text-muted-foreground", short && (hideAddress ? "hidden" : "hidden sm:inline"))}>{shortMint(w)}</span>
    </>
  );
  return (
    <Popover open={open} onOpenChange={setOpen}>
      <PopoverTrigger asChild>
        <button type="button" aria-haspopup="listbox" aria-expanded={open} aria-label={label} className={cn("flex h-10 max-w-full items-center gap-2 border border-border bg-secondary px-3 text-sm font-bold transition-colors hover:border-primary/50", className)}>
          {face(wallet, true)}
          {hideAddress && <span className="flex-1" />}
          <ChevronDown className={cn("size-4 shrink-0 text-muted-foreground transition-transform", open && "rotate-180")} aria-hidden />
        </button>
      </PopoverTrigger>
      <PopoverContent align="start" className="w-72 max-w-[calc(100vw-2rem)] gap-0 rounded-none border border-border bg-popover p-1 shadow-none ring-0">
        <p className="px-2.5 pt-1.5 pb-2 text-xs text-muted-foreground">{note}</p>
        <div role="listbox" aria-label={label}>
          {wallets.map((w) => (
            <button
              key={w}
              type="button"
              role="option"
              aria-selected={w === wallet}
              aria-label={t("walletOption", { name: nameOf(w), address: shortMint(w) })}
              onClick={() => {
                onChoose(w);
                setOpen(false);
              }}
              className={cn("flex h-10 w-full items-center gap-2 px-2.5 text-left text-sm font-bold transition-colors hover:bg-secondary", w === wallet && "bg-secondary")}
            >
              {face(w)}
              <span className="flex-1" />
              {w === wallet && <Check className="size-4 shrink-0 text-primary" aria-hidden />}
            </button>
          ))}
        </div>
        {footer}
      </PopoverContent>
    </Popover>
  );
}
