"use client";

import QRCode from "qrcode";
import { Check, ChevronDown, Copy } from "lucide-react";
import { useTranslations } from "next-intl";
import { type ComponentType, useMemo, useState } from "react";
import { ElysiumMark } from "@/components/kit/ElysiumMark";
import { NetworkArbitrumOne, NetworkBase, NetworkBinanceSmartChain, NetworkEthereum, NetworkRobinhood, NetworkSolana } from "@web3icons/react";
import { Modal } from "@/components/kit/Modal";
import { WalletAvatar } from "@/components/kit/WalletAvatar";
import { Popover, PopoverContent, PopoverTrigger } from "@/components/ui/popover";
import { chainOf, isAddressFor, type ChainId } from "@/lib/chain/chains.ts";
import { shortMint } from "@/lib/format.ts";
import { cn } from "@/lib/utils";

/** A wallet money can be deposited into: its address and what to call it. */
export interface DepositWallet {
  address: string;
  label: string;
}

/** The modules of a QR code for some text, as the squares that are dark: drawn as an SVG, so nothing is injected into the page. */
export function qrCells(text: string): { size: number; path: string } | null {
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

/** A mark drawn behind the dialog: a network's or an exchange's icon from web3icons. */
export type Mark = ComponentType<{ variant?: "mono" | "branded" | "background"; size?: number | string; className?: string }>;
/** The marks drawn behind a wallet: Solana's for a Solana wallet; for an EVM wallet, each EVM chain its address receives on, and Hyperliquid. */
const SOLANA_MARKS: Mark[] = [NetworkSolana];
const EVM_MARKS: Mark[] = [NetworkEthereum, NetworkBase, NetworkBinanceSmartChain, NetworkArbitrumOne, NetworkRobinhood, ElysiumMark];
const isEvm = (address: string) => isAddressFor("ethereum", address);
/** The mark of one chain, for a deposit limited to it. */
const CHAIN_MARK: Record<ChainId, Mark> = { solana: NetworkSolana, ethereum: NetworkEthereum, base: NetworkBase, bnb: NetworkBinanceSmartChain, arbitrum: NetworkArbitrumOne, robinhood: NetworkRobinhood, elysium: ElysiumMark };

/** The marks on the dialog's background: size in pixels, how long one trip across and one trip down take (seconds, different for each, so each takes its own path), and where in that trip it starts (a share of the trip). */
const DOODLES = [
  { size: 52, across: 21, down: 17, x0: 0.05, y0: 0.1 },
  { size: 38, across: 27, down: 19, x0: 0.8, y0: 0.2 },
  { size: 34, across: 18, down: 25, x0: 0.15, y0: 0.55 },
  { size: 56, across: 29, down: 23, x0: 0.6, y0: 0.7 },
  { size: 44, across: 24, down: 31, x0: 0.35, y0: 0.35 },
  { size: 30, across: 16, down: 22, x0: 0.9, y0: 0.85 },
  { size: 40, across: 26, down: 20, x0: 0.5, y0: 0.05 },
  { size: 24, across: 20, down: 28, x0: 0.25, y0: 0.9 },
] as const;

const sameMarks = (a: Mark[], b: Mark[]) => a.length === b.length && a.every((m, i) => m === b[i]);

/**
 * The chain marks of the chosen wallet drawn over and over (taking turns when there are several), small and muted, bouncing slowly around the dialog's background: each goes across and down at its own pace and turns back at every edge
 * (two straight-line trips that go back and forth, one for each way). Reduced motion leaves them where they start. It is clipped to the dialog and ignores the pointer.
 * When the marks change (a deposit moving from Arbitrum to Hyperliquid), each mark spins into the new one where it is, one after another.
 */
export function Doodles({ marks, count = DOODLES.length }: { marks: Mark[]; /** How many to draw, for a dialog with less room. */ count?: number }) {
  // The marks shown now, and the ones they are turning from while they change.
  const [layers, setLayers] = useState<{ marks: Mark[]; id: number }[]>([{ marks, id: 0 }]);
  const latest = layers[layers.length - 1];
  if (!sameMarks(latest.marks, marks)) setLayers([latest, { marks, id: latest.id + 1 }]);
  return (
    <div aria-hidden className="pointer-events-none absolute inset-0 overflow-hidden text-muted-foreground opacity-[0.14]">
      {DOODLES.slice(0, count).map((d, i) => (
        <span
          key={i}
          className="absolute motion-safe:animate-[doodle-x_var(--across)_linear_infinite_alternate,doodle-y_var(--down)_linear_infinite_alternate]"
          style={{ left: `calc((100% - ${d.size}px) * ${d.x0})`, top: `calc((100% - ${d.size}px) * ${d.y0})`, width: d.size, height: d.size, "--size": `${d.size}px`, "--across": `${d.across}s`, "--down": `${d.down}s`, animationDelay: `-${d.x0 * d.across}s, -${d.y0 * d.down}s` } as React.CSSProperties}
        >
          {layers.map((layer, li) => {
            const Icon = layer.marks[i % layer.marks.length];
            return (
              <span key={layer.id} className={cn("absolute inset-0", layers.length > 1 && (li < layers.length - 1 ? "doodle-out" : "doodle-in"))} style={{ animationDelay: `${i * 70}ms` }}>
                <Icon variant="mono" size={d.size} className="motion-safe:animate-[spin_90s_linear_infinite]" />
              </span>
            );
          })}
        </span>
      ))}
    </div>
  );
}

/**
 * Where to send money to a wallet of the person's own: the wallet is chosen from a dropdown (the one shown first can be set with `initial`), and its address is shown as a code to
 * scan and as text to copy. A Solana wallet or an EVM one (one address on every EVM chain); the background shows the chosen wallet's chains.
 *
 * With `chain` (a wallet's card, which watches it on one chain), only that wallet is offered and only that chain is named, so money is not sent on a network the card
 * does not show.
 */
export function DepositDialog({ open, onClose, wallets, initial, chain }: { open: boolean; onClose: () => void; wallets: DepositWallet[]; initial?: string; chain?: ChainId }) {
  const t = useTranslations("depositDlg");
  const ts = useTranslations("send");
  return (
    <Modal open={open} onClose={onClose} title={chain ? t("titleOn", { chain: chainOf(chain).label }) : ts("depositTitle")} className="sm:max-w-sm">
      <DepositContent wallets={chain && initial ? wallets.filter((w) => w.address.toLowerCase() === initial.toLowerCase()) : wallets} initial={initial} chain={chain} />
    </Modal>
  );
}

/** What the deposit dialog holds, so another dialog can show it in its own place (one dialog, one backdrop) instead of opening a second on top. */
export function DepositContent({ wallets, initial, chain }: { wallets: DepositWallet[]; initial?: string; chain?: ChainId }) {
  const [address, setAddress] = useState(() => (wallets.some((w) => w.address === initial) ? initial! : (wallets[0]?.address ?? "")));
  const current = wallets.find((w) => w.address === address)?.address ?? wallets[0]?.address ?? "";
  return (
    // The marks sit on the dialog's own background, under its words, and the body above them.
    <div className="relative -m-5 p-5 sm:-m-6 sm:p-6">
      <Doodles marks={chain ? [CHAIN_MARK[chain]] : current && isEvm(current) ? EVM_MARKS : SOLANA_MARKS} />
      <div className="relative">{wallets.length > 0 && <DepositBody wallets={wallets} address={address} setAddress={setAddress} chain={chain} />}</div>
    </div>
  );
}

/** A wallet's address to send to, as a code and as text to copy, with the wallet chosen above it when there are several. */
export function DepositBody({ wallets, address, setAddress, chain }: { wallets: DepositWallet[]; address: string; setAddress: (a: string) => void; chain?: ChainId }) {
  const t = useTranslations("depositDlg");
  const cm = useTranslations("common");
  const aw = useTranslations("addWallet");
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
        <span className="text-xs text-muted-foreground">{t("wallet")}</span>
        {wallets.length > 1 ? (
          <Popover open={menu} onOpenChange={setMenu}>
            <PopoverTrigger asChild>
              <button type="button" aria-haspopup="listbox" aria-expanded={menu} aria-label={aw("choose")} className="flex h-14 w-full items-center justify-between gap-2 border border-input bg-background/40 backdrop-blur-sm px-3 transition-colors hover:border-primary">
                {row(chosen)}
                <ChevronDown className={cn("size-4 shrink-0 text-muted-foreground transition-transform", menu && "rotate-180")} aria-hidden />
              </button>
            </PopoverTrigger>
            <PopoverContent align="start" className="w-[var(--radix-popover-trigger-width)] gap-0 rounded-none border border-border bg-popover p-1 shadow-none ring-0">
              <div role="listbox" aria-label={t("wallets")}>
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
          <svg viewBox={`-1 -1 ${qr.size + 2} ${qr.size + 2}`} role="img" aria-label={t("qr")} className="size-52" shapeRendering="crispEdges">
            <rect x="-1" y="-1" width={qr.size + 2} height={qr.size + 2} fill="#fff" />
            <path d={qr.path} fill="#000" />
          </svg>
        </div>
      ) : (
        <p role="alert" className="text-center text-sm text-muted-foreground">{t("qrFailed")}</p>
      )}

      <button type="button" onClick={copy} title={chosen.address} className="flex h-12 w-full items-center justify-between gap-3 border border-input bg-background/40 backdrop-blur-sm px-3 text-left transition-colors hover:border-primary">
        <code className="min-w-0 truncate font-mono text-xs">{chosen.address.slice(0, 14)}…{chosen.address.slice(-10)}</code>
        <span className="flex shrink-0 items-center gap-1.5 text-xs font-bold">
          {copied ? <Check className="size-4 text-primary" aria-hidden /> : <Copy className="size-4" aria-hidden />} {copied ? cm("copied") : cm("copy")}
        </span>
      </button>
      <p className="text-center text-xs text-muted-foreground">
        {chain ? t("onlyChain", { chain: chainOf(chain).label }) : isEvm(chosen.address) ? t("onlyEvm") : t("onlySolana")}
      </p>
    </div>
  );
}
