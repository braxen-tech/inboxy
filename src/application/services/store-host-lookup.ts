import type { SupabaseClient } from "@supabase/supabase-js";

// Runs in the middleware (edge runtime): import nothing that pulls Node modules (logger, workflows, Stripe…).

export interface HostStore {
  slug: string;
  domain: string;
  org: { subscription_plan: string | null; feature_overrides: unknown; suspended_at: string | null; deleted_at: string | null; store_enabled: boolean | null };
}

const hostCache = new Map<string, { at: number; value: HostStore | null }>();
const HOST_TTL_MS = 60_000;

/**
 * Which store answers on this host. Any status: Vercel only routes a domain here once it is attached and
 * verified, even if our daily check has not caught up yet. Cached per instance for a minute.
 */
export async function findStoreByHost(db: SupabaseClient, host: string): Promise<HostStore | null> {
  const hit = hostCache.get(host);
  if (hit && Date.now() - hit.at < HOST_TTL_MS) return hit.value;
  const { data } = await db
    .from("store_domains")
    .select("domain, organizations!inner(slug, subscription_plan, feature_overrides, suspended_at, deleted_at, store_enabled)")
    .eq("domain", host)
    .maybeSingle();
  const org = (data?.organizations ?? null) as (HostStore["org"] & { slug: string }) | null;
  const value = data && org ? { slug: org.slug, domain: data.domain as string, org } : null;
  hostCache.set(host, { at: Date.now(), value });
  if (hostCache.size > 5000) hostCache.clear();
  return value;
}
