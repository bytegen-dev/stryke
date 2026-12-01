"use client";

import QRCode from "qrcode";
import { Check, ChevronDown, Copy } from "lucide-react";
import { useMemo, useState } from "react";
import { NetworkSolana } from "@web3icons/react";
import { Modal } from "@/components/kit/Modal";
import { WalletAvatar } from "@/components/kit/WalletAvatar";
import { Popover, PopoverContent, PopoverTrigger } from "@/components/ui/popover";
import { shortMint } from "@/lib/format.ts";
import { cn } from "@/lib/utils";

/** A wallet money can be deposited into: its address and what to call it. */
export interface DepositWallet {
  address: string;
  label: string;
}

/** The modules of a QR code for some text, as the squares that are dark: drawn as an SVG, so nothing is injected into the page. */
function qrCells(text: string): { size: number; path: string } | null {
  try {
    const { modules } = QRCode.create(text, { errorCorrectionLevel: "M" });
    const size = modules.size;
    let path = "";
    for (let y = 0; y < size; y++) for (let x = 0; x < size; x++) if (modules.get(x, y)) path += `M${x} ${y}h1v1h-1z`;
    return { size, path };
  } catch {
    return null;
  }
}

/** Where the Solana marks sit behind the dialog: edge, size in pixels and turn, kept to the sides so the code and address stay clear. */
const DOODLES = [
  { top: "3%", left: "-6%", size: 64, turn: -18 },
  { top: "14%", right: "-5%", size: 44, turn: 14 },
  { top: "36%", left: "-8%", size: 40, turn: 22 },
  { top: "48%", right: "-7%", size: 72, turn: -12 },
  { top: "66%", left: "-4%", size: 52, turn: -26 },
  { bottom: "10%", right: "6%", size: 34, turn: 20 },
  { bottom: "-4%", left: "30%", size: 60, turn: -8 },
  { top: "26%", right: "26%", size: 22, turn: 30 },
] as const;

/** The Solana mark drawn over and over, small and muted, behind the dialog's words. It is clipped by the dialog's own corners and ignores the pointer. */
function Doodles() {
  return (
    <div aria-hidden className="pointer-events-none absolute inset-0 -z-10 text-muted-foreground opacity-[0.12]">
      {DOODLES.map((d, i) => {
        const { size, turn, ...place } = d;
        return (
          <span key={i} className="absolute" style={{ ...place, width: size, height: size, transform: `rotate(${turn}deg)` }}>
            <NetworkSolana variant="mono" size={size} />
          </span>
        );
      })}
    </div>
  );
}

/**
 * Where to send money to a wallet of the person's own: the wallet is chosen from a dropdown (the one shown first can be set with `initial`), and its address is shown as a code to
 * scan and as text to copy. Solana only.
 */
export function DepositDialog({ open, onClose, wallets, initial }: { open: boolean; onClose: () => void; wallets: DepositWallet[]; initial?: string }) {
  return (
    <Modal open={open} onClose={onClose} title="Deposit to your wallet" className="sm:max-w-sm">
      <Doodles />
      {wallets.length > 0 && <Body wallets={wallets} initial={initial} />}
    </Modal>
  );
}

function Body({ wallets, initial }: { wallets: DepositWallet[]; initial?: string }) {
  const [address, setAddress] = useState(() => (wallets.some((w) => w.address === initial) ? initial! : wallets[0].address));
  const [menu, setMenu] = useState(false);
  const [copied, setCopied] = useState(false);
  const chosen = wallets.find((w) => w.address === address) ?? wallets[0];
  const qr = useMemo(() => qrCells(chosen.address), [chosen.address]);
  const copy = () => void navigator.clipboard?.writeText(chosen.address).then(() => (setCopied(true), setTimeout(() => setCopied(false), 1600)));
  const row = (w: DepositWallet) => (
    <span className="flex min-w-0 items-center gap-2.5">
      <WalletAvatar address={w.address} size={24} />
      <span className="flex min-w-0 flex-col text-left">
        <span className="truncate text-sm font-bold">{w.label}</span>
        <span className="font-mono text-xs text-muted-foreground">{shortMint(w.address)}</span>
      </span>
    </span>
  );
  return (
    <div className="flex flex-col gap-4">
      <div className="flex flex-col gap-2">
        <span className="text-xs text-muted-foreground">Wallet</span>
        {wallets.length > 1 ? (
          <Popover open={menu} onOpenChange={setMenu}>
            <PopoverTrigger asChild>
              <button type="button" aria-haspopup="listbox" aria-expanded={menu} aria-label="Choose a wallet" className="flex h-14 w-full items-center justify-between gap-2 border border-input px-3 transition-colors hover:border-primary">
                {row(chosen)}
                <ChevronDown className={cn("size-4 shrink-0 text-muted-foreground transition-transform", menu && "rotate-180")} aria-hidden />
              </button>
            </PopoverTrigger>
            <PopoverContent align="start" className="w-[var(--radix-popover-trigger-width)] gap-0 rounded-none border border-border bg-popover p-1 shadow-none ring-0">
              <div role="listbox" aria-label="Wallets">
                {wallets.map((w) => (
                  <button key={w.address} type="button" role="option" aria-selected={w.address === chosen.address} onClick={() => { setAddress(w.address); setMenu(false); }} className={cn("flex h-14 w-full items-center justify-between gap-2 px-3 transition-colors hover:bg-secondary", w.address === chosen.address && "bg-secondary")}>
                    {row(w)}
                    {w.address === chosen.address && <Check className="size-4 shrink-0 text-primary" aria-hidden />}
                  </button>
                ))}
              </div>
            </PopoverContent>
          </Popover>
        ) : (
          <div className="flex h-14 items-center border border-border px-3">{row(chosen)}</div>
        )}
      </div>

      {qr ? (
        // White around and behind the squares: a code needs light margin and dark squares on light to scan, whatever the theme.
        <div className="mx-auto bg-white p-3">
          <svg viewBox={`-1 -1 ${qr.size + 2} ${qr.size + 2}`} role="img" aria-label="QR code of the wallet address" className="size-52" shapeRendering="crispEdges">
            <rect x="-1" y="-1" width={qr.size + 2} height={qr.size + 2} fill="#fff" />
            <path d={qr.path} fill="#000" />
          </svg>
        </div>
      ) : (
        <p role="alert" className="text-center text-sm text-muted-foreground">The code couldn&apos;t be drawn. Copy the address instead.</p>
      )}

      <button type="button" onClick={copy} className="flex min-h-12 w-full items-center justify-between gap-3 border border-input px-3 py-2 text-left transition-colors hover:border-primary">
        <code className="min-w-0 break-all font-mono text-xs leading-relaxed">{chosen.address}</code>
        <span className="flex shrink-0 items-center gap-1.5 text-xs font-bold">
          {copied ? <Check className="size-4 text-primary" aria-hidden /> : <Copy className="size-4" aria-hidden />} {copied ? "Copied" : "Copy"}
        </span>
      </button>
      <p className="text-center text-xs text-muted-foreground">Send Solana assets only. Anything sent on another network is lost.</p>
    </div>
  );
}
