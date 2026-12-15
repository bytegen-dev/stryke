import type { Metadata, Viewport } from "next";
import { NextIntlClientProvider } from "next-intl";
import { getLocale } from "next-intl/server";
import { JetBrains_Mono, Saira } from "next/font/google";
import { Providers } from "@/components/Providers";
import { SettingsProvider } from "@/components/SettingsProvider";
import { SigningWalletProvider } from "@/components/SigningWalletProvider";
import { PwaRegister } from "@/components/PwaRegister";
import { UpdatePrompt } from "@/components/UpdatePrompt";
import { HEAD_SCRIPT } from "@/lib/settings.ts";
import "./globals.css";

// The same two typefaces as the landing page: Saira, the closest face to the logo's lettering, for headings and buttons; JetBrains Mono for numbers, tables and body text.
const display = Saira({ subsets: ["latin", "latin-ext"], weight: ["500", "700"], style: ["normal", "italic"], variable: "--font-display", display: "swap" });
const data = JetBrains_Mono({ subsets: ["latin", "latin-ext"], weight: ["400", "700"], variable: "--font-data", display: "swap" });

const siteUrl = process.env.NEXT_PUBLIC_SITE_URL ?? "http://localhost:3200";

export const metadata: Metadata = {
  metadataBase: new URL(siteUrl),
  title: { default: "Stryke CoTrader", template: "%s | Stryke CoTrader" },
  description: "An AI CoTrader that watches your trades with you, learns from your past, and tells you when your own rules say to act.",
  applicationName: "Stryke CoTrader",
  manifest: "/manifest.webmanifest",
  icons: { apple: [{ url: "/icons/apple-touch-icon.png", sizes: "180x180", type: "image/png" }] },
  appleWebApp: { capable: true, title: "Stryke", statusBarStyle: "black-translucent" },
  alternates: { canonical: "/" },
  // Only the sign-in page is indexed (see robots.ts); the screens behind it are not.
  robots: { index: true, follow: true },
  openGraph: {
    type: "website",
    siteName: "Stryke CoTrader",
    title: "Stryke CoTrader",
    description: "An AI CoTrader that watches your trades with you, learns from your past, and tells you when your own rules say to act.",
    url: "/",
    locale: "en_US",
  },
  twitter: {
    card: "summary_large_image",
    title: "Stryke CoTrader",
    description: "An AI CoTrader that watches your trades with you, learns from your past, and tells you when your own rules say to act.",
  },
};

export const viewport: Viewport = { width: "device-width", initialScale: 1, viewportFit: "cover", themeColor: "#000000" };

export default async function RootLayout({ children }: { children: React.ReactNode }) {
  const locale = await getLocale();
  return (
    <html lang={locale} suppressHydrationWarning className={`h-full font-sans ${display.variable} ${data.variable}`}>
      <head>
        {/* Sets the saved theme before the first paint, so there is no flash of dark on a light device.
            A raw <script> is used intentionally: next/script's beforeInteractive strategy placed it in a
            position that caused hydration mismatches and a reload loop in this Next.js version. */}
        {/* eslint-disable-next-line @next/next/no-sync-scripts */}
        <script dangerouslySetInnerHTML={{ __html: HEAD_SCRIPT }} />
        {/* Installed on an iPhone, the first layout is a status bar short and jumps a moment later; the screen's own height is right from the start (globals.css). */}
        <script dangerouslySetInnerHTML={{ __html: "if(navigator.standalone)document.documentElement.style.setProperty('--screen-h',screen.height+'px')" }} />
      </head>
      <body className="flex min-h-dvh flex-col bg-background text-foreground antialiased">
        <NextIntlClientProvider>
          <SettingsProvider>
            <SigningWalletProvider>
              <Providers>
                <div id="app-layer" className="relative z-10 flex min-h-dvh w-full flex-1 flex-col">{children}</div>
              </Providers>
            </SigningWalletProvider>
          </SettingsProvider>
          <PwaRegister />
          <UpdatePrompt />
        </NextIntlClientProvider>
      </body>
    </html>
  );
}
