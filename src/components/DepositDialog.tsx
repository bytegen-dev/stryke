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

/** Where the Solana marks sit on the dialog's background: place as a share of its width and height, size in pixels, turn, and how long one drift takes. They stay toward the sides so the code and address stay clear. */
const DOODLES = [
  { x: 4, y: 4, size: 52, turn: -18, secs: 19 },
  { x: 84, y: 9, size: 38, turn: 14, secs: 23 },
  { x: 2, y: 34, size: 34, turn: 22, secs: 21 },
  { x: 86, y: 44, size: 56, turn: -12, secs: 26 },
  { x: 5, y: 68, size: 44, turn: -26, secs: 22 },
  { x: 82, y: 80, size: 32, turn: 20, secs: 18 },
  { x: 40, y: 91, size: 40, turn: -8, secs: 24 },
  { x: 62, y: 3, size: 22, turn: 30, secs: 20 },
] as const;

/** The Solana mark drawn over and over, small and muted, on the dialog's background. Each drifts slowly (not at all with reduced motion). It is clipped to the dialog and ignores the pointer. */
function Doodles() {
  return (
    <div aria-hidden className="pointer-events-none absolute inset-0 overflow-hidden text-muted-foreground opacity-[0.14]">
      {DOODLES.map((d, i) => (
        <span
          key={i}
          className="absolute motion-safe:animate-[doodle-drift_var(--secs)_ease-in-out_infinite_alternate]"
          style={{ left: `${d.x}%`, top: `${d.y}%`, width: d.size, height: d.size, "--turn": `${d.turn}deg`, "--secs": `${d.secs}s`, animationDelay: `-${i * 3}s`, transform: `rotate(${d.turn}deg)` } as React.CSSProperties}
        >
          <NetworkSolana variant="mono" size={d.size} />
        </span>
      ))}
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
      {/* The marks sit on the dialog's own background, under its words, and the body above them. */}
      <div className="relative -m-5 p-5 sm:-m-6 sm:p-6">
        <Doodles />
        <div className="relative">{wallets.length > 0 && <Body wallets={wallets} initial={initial} />}</div>
      </div>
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
              <button type="button" aria-haspopup="listbox" aria-expanded={menu} aria-label="Choose a wallet" className="flex h-14 w-full items-center justify-between gap-2 border border-input bg-background/40 backdrop-blur-sm px-3 transition-colors hover:border-primary">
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
          <div className="flex h-14 items-center border border-border bg-background/40 backdrop-blur-sm px-3">{row(chosen)}</div>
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

      <button type="button" onClick={copy} title={chosen.address} className="flex h-12 w-full items-center justify-between gap-3 border border-input bg-background/40 backdrop-blur-sm px-3 text-left transition-colors hover:border-primary">
        <code className="min-w-0 truncate font-mono text-xs">{chosen.address.slice(0, 14)}…{chosen.address.slice(-10)}</code>
        <span className="flex shrink-0 items-center gap-1.5 text-xs font-bold">
          {copied ? <Check className="size-4 text-primary" aria-hidden /> : <Copy className="size-4" aria-hidden />} {copied ? "Copied" : "Copy"}
        </span>
      </button>
      <p className="text-center text-xs text-muted-foreground">Send Solana assets only. Anything sent on another network is lost.</p>
    </div>
  );
}
