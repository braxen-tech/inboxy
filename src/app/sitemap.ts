import { siteUrl } from "@/lib/site-url";
import type { MetadataRoute } from "next";
import { creatorMarketingEnabled } from "@/lib/features";
import { getAdminClient } from "@/infrastructure/repositories/supabase-clients";
import { hasFeature } from "@/lib/plans";

const SITE_URL = siteUrl();

export const revalidate = 3600;

/** Published stores on the platform address. Stores with their own active domain list themselves there. */
async function storeEntries(): Promise<MetadataRoute.Sitemap> {
  try {
    const { data } = await getAdminClient()
      .from("organizations")
      .select("slug, subscription_plan, feature_overrides, store_page_published_at, store_domains(status)")
      .eq("store_enabled", true)
      .is("deleted_at", null)
      .is("suspended_at", null)
      .limit(5000);
    return (data ?? [])
      .filter((o) => {
        const linked = Array.isArray(o.store_domains) ? o.store_domains[0] : o.store_domains;
        const ownDomain = (linked as { status?: string } | null)?.status === "active" && hasFeature(o, "custom_domain");
        return !ownDomain && hasFeature(o, "creator_store");
      })
      .map((o) => ({
        url: `${SITE_URL}/s/${o.slug}`,
        lastModified: o.store_page_published_at ? new Date(o.store_page_published_at) : undefined,
        changeFrequency: "weekly" as const,
        priority: 0.6,
      }));
  } catch {
    return [];
  }
}

export default async function sitemap(): Promise<MetadataRoute.Sitemap> {
  const now = new Date();
  return [
    { url: `${SITE_URL}/`, lastModified: now, changeFrequency: "weekly", priority: 1 },
    ...(creatorMarketingEnabled()
      ? [{ url: `${SITE_URL}/creators`, lastModified: now, changeFrequency: "weekly" as const, priority: 0.9 }]
      : []),
    { url: `${SITE_URL}/privacy`, lastModified: now, changeFrequency: "yearly", priority: 0.2 },
    { url: `${SITE_URL}/terms`, lastModified: now, changeFrequency: "yearly", priority: 0.2 },
    ...(await storeEntries()),
  ];
}
