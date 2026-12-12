import { revalidatePath, unstable_cache, updateTag } from "next/cache";
import { getAdminClient } from "@/infrastructure/repositories/supabase-clients";
import { getStorefront, type Storefront } from "./storefront";

/** How long a store's data may be served from cache before it is read again (seconds). */
const STOREFRONT_TTL = 60;

export function storefrontTag(slug: string): string {
  return `storefront:${slug}`;
}

/**
 * The public store's data, cached per store for a minute. Store pages are rendered on every request (the visitor's
 * language comes from cookies), so this is what keeps each visit from running the storefront queries again.
 */
export function getCachedStorefront(slug: string): Promise<Storefront | null> {
  return unstable_cache(() => getStorefront(getAdminClient(), slug), ["storefront", slug], {
    revalidate: STOREFRONT_TTL,
    tags: [storefrontTag(slug)],
  })();
}

/** After the company changes its store (publish, on/off, banner, domain): drop the cached data and pages now. Server actions only. */
export function revalidateStorefront(slug: string): void {
  updateTag(storefrontTag(slug));
  revalidatePath(`/s/${slug}`, "layout");
}
