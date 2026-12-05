import type { MetadataRoute } from "next";

const siteUrl = (process.env.NEXT_PUBLIC_SITE_URL ?? "http://localhost:3200").replace(/\/+$/, "");

// Only the sign-in page is for search engines: everything else is a signed-in screen or an API.
export default function robots(): MetadataRoute.Robots {
  return { rules: { userAgent: "*", allow: "/$", disallow: ["/api/", "/admin"] }, sitemap: `${siteUrl}/sitemap.xml`, host: siteUrl };
}
