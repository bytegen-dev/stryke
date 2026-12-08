import { ExchangeHyperliquid } from "@web3icons/react";
import { useId } from "react";

/** The X and GitHub marks as small inline SVGs, drawn in the text colour. */
export function XIcon({ className }: { className?: string }) {
  return (
    <svg viewBox="0 0 24 24" fill="currentColor" className={className} aria-hidden focusable={false}>
      <path d="M18.244 2.25h3.308l-7.227 8.26 8.502 11.24H16.17l-5.214-6.817L4.99 21.75H1.68l7.73-8.835L1.254 2.25H8.08l4.713 6.231zm-1.161 17.52h1.833L7.084 4.126H5.117z" />
    </svg>
  );
}

export function GithubIcon({ className }: { className?: string }) {
  return (
    <svg viewBox="0 0 24 24" fill="currentColor" className={className} aria-hidden focusable={false}>
      <path d="M12 .297c-6.63 0-12 5.373-12 12 0 5.303 3.438 9.8 8.205 11.385.6.113.82-.258.82-.577 0-.285-.01-1.04-.015-2.04-3.338.724-4.042-1.61-4.042-1.61C4.422 18.07 3.633 17.7 3.633 17.7c-1.087-.744.084-.729.084-.729 1.205.084 1.838 1.236 1.838 1.236 1.07 1.835 2.809 1.305 3.495.998.108-.776.417-1.305.76-1.605-2.665-.3-5.466-1.332-5.466-5.93 0-1.31.465-2.38 1.235-3.22-.135-.303-.54-1.523.105-3.176 0 0 1.005-.322 3.3 1.23.96-.267 1.98-.399 3-.405 1.02.006 2.04.138 3 .405 2.28-1.552 3.285-1.23 3.285-1.23.645 1.653.24 2.873.12 3.176.765.84 1.23 1.91 1.23 3.22 0 4.61-2.805 5.625-5.475 5.92.42.36.81 1.096.81 2.22 0 1.606-.015 2.896-.015 3.286 0 .315.21.69.825.57C20.565 22.092 24 17.592 24 12.297c0-6.627-5.373-12-12-12" />
    </svg>
  );
}

/** Hyperliquid's mark (web3icons), drawn in the text colour so it sits with the other plain icons around it. */
export function HyperliquidIcon({ className }: { className?: string }) {
  return <ExchangeHyperliquid variant="mono" className={className} aria-hidden focusable={false} />;
}

/** Strike Finance's mark, from the logo on app.strikefinance.org: the S-bolt alone, in the text colour. */
export function StrikeIcon({ className }: { className?: string }) {
  return (
    <svg viewBox="9 4 33 45" className={className} aria-hidden focusable={false}>
      <path d="M37.1644 26.1402C38.3471 27.3597 39.076 29.0244 39.076 30.8576C39.076 34.5429 36.1313 37.5438 32.4621 37.632H26.7327L23.6567 41.0209L17.5754 47.7193L19.5241 38.8852L19.8008 37.632H10.1402L14.8382 31.7184H23.5702L22.2656 37.632L21.8748 39.4038L23.4829 37.632L28.8509 31.7184L31.5768 28.7158H19.1091V28.7141H18.5376V28.708C16.6927 28.6639 15.0319 27.8835 13.8353 26.6493C12.6518 25.4289 11.9238 23.7651 11.9238 21.9319C11.9238 18.2465 14.8685 15.2456 18.5376 15.1575H24.267L27.3431 11.7694L33.4244 5.07016L31.4757 13.9042L31.199 15.1575H40.8595L36.1616 21.071H27.4296L28.7342 15.1575L29.125 13.3856L27.5169 15.1575L22.1489 21.071L19.4229 24.0736H31.8907V24.0762H32.4621V24.0823C34.3062 24.1264 35.9679 24.9068 37.1644 26.141V26.1402Z" fill="currentColor" />
    </svg>
  );
}

/** Phoenix's mark: a flame rising from a wing, drawn for this app in Phoenix's orange. */
export function PhoenixIcon({ className }: { className?: string }) {
  return (
    <svg viewBox="0 0 32 32" className={className} aria-hidden focusable={false}>
      <path d="M16 2c1.2 4.2 5.6 6.4 5.6 11 0 2.2-1 3.9-2.4 5 .2-1.6-.4-3-1.6-4.2C17 16.4 16 18 16 20c-2.4-1.2-3.6-3.4-3.2-6C10.6 15.4 9 17.8 9 20.6 9 25 12.1 28 16 30c-6.6-.4-12-5-12-11 0-4 2.2-6.6 4.4-9.4C10.4 7.2 11.4 4.8 11 2c2 1.2 3.4 2.6 4.2 4.4C15.8 5 16 3.6 16 2Z" fill="#FF6A1A" />
      <path d="M16 30c5.6-.8 10-4.4 11-9.4.6-3-.4-5.8-2-8 .2 2.4-.8 4.4-2.8 5.6.6-1.8.2-3.6-1-5-.8 3.2-3 4.8-5.2 7.2-1.6 1.8-2 4.2-2 9.6Z" fill="#FFB347" />
    </svg>
  );
}

/** Polymarket's mark, from its pinned-tab icon on polymarket.com. It takes the colour of the text around it. */
export function PolymarketIcon({ className }: { className?: string }) {
  return (
    <svg viewBox="341 590 1330 1330" className={className} aria-hidden focusable={false} fill="currentColor">
      <g transform="translate(0,2184) scale(0.1,-0.1)">
        <path d="M10445 15709 c-2667 -764 -4860 -1391 -4872 -1394 l-23 -5 0 -3345 0 -3344 23 -7 c79 -25 9722 -2782 9724 -2780 2 1 2 2761 1 6133 l-3 6129 -4850 -1387z m3915 -1910 c0 -1939 -1 -2041 -17 -2037 -160 43 -7100 2032 -7105 2037 -7 6 7068 2037 7105 2040 16 1 17 -102 17 -2040z m-4263 -1806 c1976 -565 3591 -1028 3590 -1029 -4 -4 -7141 -2045 -7169 -2051 l-28 -5 0 2056 c0 1131 3 2056 8 2056 4 0 1623 -462 3599 -1027z m4263 -3864 l0 -2041 -27 5 c-16 3 -1617 460 -3560 1016 -1942 556 -3535 1011 -3539 1011 -4 0 -4 3 0 7 5 6 7095 2040 7119 2042 4 1 7 -918 7 -2040z" />
      </g>
    </svg>
  );
}

/** Jupiter's mark, from the icon on jup.ag. */
export function JupiterIcon({ className }: { className?: string }) {
  // One gradient id per drawing: the same icon sits in the sidebar, the mobile menu and the page, and a shared id would point them all at a copy inside a hidden menu, which draws nothing.
  const grad = `jup-grad-${useId().replace(/:/g, "")}`;
  return (
    <svg viewBox="0 0 32.285 32" className={className} aria-hidden focusable={false}>
      <defs>
        <linearGradient id={grad} x1="21.5" x2="6.667" y1="6.5" y2="32" gradientUnits="userSpaceOnUse">
          <stop offset="0" stopColor="#ACF47D" />
          <stop offset="1" stopColor="#00BEF0" />
        </linearGradient>
      </defs>
      <path d="M3.09 25.167a16.433 16.433 0 0 0 11.621 6.75c-1.185-1.784-2.907-3.424-5.057-4.673-2.15-1.25-4.428-1.931-6.563-2.077Z" fill={`url(#${grad})`} />
      <path d="M12.543 22.27C8.4 19.864 3.916 19.25.708 20.334c.31 1.024.718 2.015 1.22 2.96 2.787-.065 5.83.692 8.663 2.337 2.832 1.645 4.998 3.915 6.323 6.369 1.07-.033 2.134-.17 3.177-.407-.648-3.323-3.406-6.915-7.548-9.323Z" fill={`url(#${grad})`} />
      <path d="M32.285 12.5A16.42 16.42 0 0 0 11.846.627c3.546.434 7.48 1.765 11.34 4.007 3.86 2.242 6.967 5.001 9.1 7.868Z" fill={`url(#${grad})`} />
      <path d="M27.127 20.358c-1.815-3.013-4.923-5.9-8.753-8.124-3.83-2.225-7.875-3.495-11.389-3.58-3.091-.072-5.411.826-6.363 2.466l-.02.028c-.085.308-.159.616-.226.925 1.33-.525 2.87-.817 4.584-.85 3.81-.071 8.073 1.147 12.008 3.433 3.935 2.286 7.108 5.388 8.932 8.732.818 1.506 1.329 2.99 1.53 4.407.236-.21.467-.428.691-.654l.016-.032c.952-1.641.584-4.101-1.01-6.75Z" fill={`url(#${grad})`} />
      <path d="M15.46 17.248C9.598 13.842 3.117 13.309 0 15.685c.006.745.063 1.488.17 2.224a12.904 12.904 0 0 1 2.817-.522c3.483-.262 7.322.709 10.806 2.734 3.484 2.025 6.23 4.88 7.728 8.033.414.864.73 1.771.941 2.706a16.43 16.43 0 0 0 2.017-.953c.522-3.886-3.152-9.251-9.018-12.659Z" fill={`url(#${grad})`} />
      <path d="M30.143 15.314c-1.835-3.01-4.97-5.904-8.827-8.144-3.857-2.239-7.918-3.53-11.443-3.633-2.688-.078-4.77.574-5.848 1.804 4.48-.76 10.392.517 16.121 3.845 5.73 3.329 9.767 7.832 11.326 12.1.534-1.545.07-3.676-1.329-5.972Z" fill={`url(#${grad})`} />
    </svg>
  );
}
