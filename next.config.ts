import type { NextConfig } from "next";
import createNextIntlPlugin from "next-intl/plugin";

// After a move to a new domain: every host in OLD_SITE_HOSTS (comma separated, no scheme, for example "old.example.com") sends each path to the same path on NEXT_PUBLIC_SITE_URL.
// Read at build time, so a change needs a new deploy.
const siteBase = (process.env.NEXT_PUBLIC_SITE_URL ?? "").replace(/\/+$/, "");
const oldHosts = (process.env.OLD_SITE_HOSTS ?? "").split(",").map((h) => h.trim()).filter(Boolean);
const moved = siteBase.startsWith("https://")
  ? oldHosts.map((host) => ({ source: "/:path*", has: [{ type: "host" as const, value: host }], destination: `${siteBase}/:path*`, permanent: true }))
  : [];

// Each build has an id the running page can compare with the server's (`/api/version`), so an open tab knows when a newer version is out.
const buildId = process.env.VERCEL_GIT_COMMIT_SHA ?? String(Date.now());

const nextConfig: NextConfig = {
  env: { NEXT_PUBLIC_BUILD_ID: buildId },
  // The local development database is loaded only when it is used (never in production), so it is not bundled with the app.
  serverExternalPackages: ["@electric-sql/pglite"],
  // No build cache: Vercel restored one and shipped the new scripts with the stylesheet of an earlier build, so new screens were drawn unstyled.
  experimental: { turbopackFileSystemCacheForBuild: false },
  // Every next/image here is `unoptimized`, so the image optimizer (and its sharp binaries, about 65 MB) is never used. Without these two lines Next copies sharp into each of the
  // page functions, which is most of what each deployment stores under Functions.
  images: { unoptimized: true },
  outputFileTracingExcludes: { "*": ["node_modules/sharp/**", "node_modules/@img/**", "node_modules/.pnpm/sharp@*/**", "node_modules/.pnpm/@img+*/**"] },
  async redirects() {
    // The Watch screen is now Wallets: old links, bookmarks and notifications from before the rename still arrive.
    // Paper trading is now Demo, at /demo.
    return [
      ...moved,
      { source: "/watch", destination: "/wallets", permanent: true },
      { source: "/paper", destination: "/demo", permanent: true },
      { source: "/paper/:path*", destination: "/demo/:path*", permanent: true },
    ];
  },
  async headers() {
    return [
      // The service worker is always fetched fresh, so a new version takes over at once.
      { source: "/sw.js", headers: [{ key: "Cache-Control", value: "no-cache, no-store, must-revalidate" }, { key: "Service-Worker-Allowed", value: "/" }] },
      { source: "/manifest.webmanifest", headers: [{ key: "Cache-Control", value: "public, max-age=86400" }] },
    ];
  },
  // Tailwind runs as a Turbopack loader on the stylesheets (no PostCSS config needed).
  turbopack: {
    rules: {
      "*.css": {
        loaders: ["@tailwindcss/turbopack"],
        as: "*.css",
      },
    },
  },
};

const withNextIntl = createNextIntlPlugin("./src/i18n/request.ts");

export default withNextIntl(nextConfig);
