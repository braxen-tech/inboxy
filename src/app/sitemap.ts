import { siteUrl } from "@/lib/site-url";
import type { MetadataRoute } from "next";
import { creatorMarketingEnabled } from "@/lib/features";

const SITE_URL = siteUrl();

export default function sitemap(): MetadataRoute.Sitemap {
  const now = new Date();
  return [
    { url: `${SITE_URL}/`, lastModified: now, changeFrequency: "weekly", priority: 1 },
    ...(creatorMarketingEnabled()
      ? [{ url: `${SITE_URL}/creators`, lastModified: now, changeFrequency: "weekly" as const, priority: 0.9 }]
      : []),
    { url: `${SITE_URL}/privacy`, lastModified: now, changeFrequency: "yearly", priority: 0.2 },
    { url: `${SITE_URL}/terms`, lastModified: now, changeFrequency: "yearly", priority: 0.2 },
  ];
}
