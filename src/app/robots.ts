import { siteUrl } from "@/lib/site-url";
import type { MetadataRoute } from "next";

const SITE_URL = siteUrl();

/** Public pages are crawlable; the app, the student portal and the APIs are not. Staging is never indexed. */
export default function robots(): MetadataRoute.Robots {
  if (process.env.VERCEL_ENV && process.env.VERCEL_ENV !== "production") {
    return { rules: { userAgent: "*", disallow: "/" } };
  }
  return {
    rules: {
      userAgent: "*",
      allow: ["/", "/creators", "/s/", "/privacy", "/terms"],
      disallow: ["/api/", "/admin", "/portal/", "/onboarding", "/invite/", "/widget", "/checkout/", "/s/*/obrigado"],
    },
    sitemap: `${SITE_URL}/sitemap.xml`,
  };
}
