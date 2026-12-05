import type { NextConfig } from "next";

const nextConfig: NextConfig = {
  // The local development database is loaded only when it is used (never in production), so it is not bundled with the app.
  serverExternalPackages: ["@electric-sql/pglite"],
  async redirects() {
    // The Watch screen is now Wallets: old links, bookmarks and notifications from before the rename still arrive.
    // Paper trading is now Demo, at /demo.
    return [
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

export default nextConfig;
