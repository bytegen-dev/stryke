"use client";

import QRCode from "qrcode";
import { Check, Copy } from "lucide-react";
import { useMemo, useState } from "react";
import { Modal } from "@/components/kit/Modal";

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

/** The address to send to, as a picture to scan and as text to copy. For the person's own Replay wallet: money sent to it is theirs, in a wallet only they can sign for. */
export function DepositDialog({ open, onClose, address, title = "Deposit", chain = "Solana" }: { open: boolean; onClose: () => void; address: string; title?: string; /** The chain the address is on, for the words under the code. */ chain?: string }) {
  const [copied, setCopied] = useState(false);
  const qr = useMemo(() => qrCells(address), [address]);
  const copy = () => void navigator.clipboard?.writeText(address).then(() => (setCopied(true), setTimeout(() => setCopied(false), 1600)));
  return (
    <Modal open={open} onClose={onClose} title={title} className="sm:max-w-sm">
      <div className="flex flex-col items-center gap-4">
        {qr ? (
          // White around and behind the squares: a code needs light margin and dark squares on light to scan, whatever the theme.
          <div className="bg-white p-3">
            <svg viewBox={`-1 -1 ${qr.size + 2} ${qr.size + 2}`} role="img" aria-label="QR code of the wallet address" className="size-52" shapeRendering="crispEdges">
              <rect x="-1" y="-1" width={qr.size + 2} height={qr.size + 2} fill="#fff" />
              <path d={qr.path} fill="#000" />
            </svg>
          </div>
        ) : (
          <p role="alert" className="text-sm text-muted-foreground">The code couldn&apos;t be drawn. Copy the address instead.</p>
        )}
        <div className="flex w-full flex-col gap-2">
          <span className="text-xs text-muted-foreground">Your {chain} address</span>
          <div className="flex items-stretch">
            <code className="min-w-0 flex-1 break-all border border-input px-3 py-2 font-mono text-xs leading-relaxed">{address}</code>
            <button type="button" onClick={copy} aria-label={copied ? "Address copied" : "Copy the address"} className="grid w-11 shrink-0 place-items-center border border-l-0 border-input text-muted-foreground transition-colors hover:text-foreground">
              {copied ? <Check className="size-4 text-primary" aria-hidden /> : <Copy className="size-4" aria-hidden />}
            </button>
          </div>
        </div>
        <p className="text-center text-xs text-muted-foreground">Send {chain} assets only. Anything sent on another network is lost.</p>
      </div>
    </Modal>
  );
}
