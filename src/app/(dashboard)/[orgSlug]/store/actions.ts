"use server";

import { revalidateStorefront } from "@/application/services/storefront-cache";
import { getTranslations } from "next-intl/server";

import { z } from "zod/v4";
import { getAdminClient } from "@/infrastructure/repositories/supabase-clients";
import { requireOrgAdminWithFeature } from "@/lib/authz-server";

/** Translated message for a key; unknown keys (e.g. zod defaults) pass through. */
async function e(key: string, values?: Record<string, string | number>): Promise<string> {
  const t = await getTranslations("storeErrors");
  return t.has(key) ? t(key, values) : key;
}

/** Admin of the company with the creator module; then the admin client, always filtered by organization_id. */
async function getOrgForOwner(orgSlug: string) {
  const auth = await requireOrgAdminWithFeature(orgSlug, "creator_store");
  if (!auth.ok) return { error: auth.error };
  return { org: { id: auth.org.id, slug: orgSlug }, supabase: getAdminClient() };
}


export async function toggleStoreEnabled(orgSlug: string, enabled: boolean) {
  const result = await getOrgForOwner(orgSlug);
  if ("error" in result) return { error: result.error };
  const { org, supabase } = result;

  const { error } = await supabase
    .from("organizations")
    .update({ store_enabled: enabled })
    .eq("id", org.id);

  if (error) return { error: await e("couldnTUpdate") };

  revalidateStorefront(orgSlug);
  return { success: true };
}

// --- Promo banner ---

const bannerSchema = z.object({
  orgSlug: z.string().min(1),
  text: z.string().min(1).max(300),
  linkUrl: z.string().max(2048).optional().or(z.literal("")),
  linkProductId: z.string().uuid().optional().nullable(),
  linkCourseId: z.string().uuid().optional().nullable(),
  linkLabel: z.string().max(80).optional().or(z.literal("")),
  visibleFrom: z.string().optional().or(z.literal("")),
  visibleUntil: z.string().optional().or(z.literal("")),
  active: z.boolean(),
  discountId: z.string().uuid().optional().nullable(),
});

export async function upsertStoreBanner(raw: z.infer<typeof bannerSchema>) {
  const parsed = bannerSchema.safeParse(raw);
  if (!parsed.success) return { error: await e("invalidData") };

  const { orgSlug, text, linkUrl, linkProductId, linkCourseId, linkLabel, visibleFrom, visibleUntil, active, discountId } = parsed.data;
  const result = await getOrgForOwner(orgSlug);
  if ("error" in result) return { error: result.error };
  const { org, supabase } = result;

  const { error } = await supabase.from("store_banners").upsert(
    {
      organization_id: org.id,
      text,
      link_url: linkUrl || null,
      link_product_id: linkProductId || null,
      link_course_id: linkCourseId || null,
      link_label: linkLabel || null,
      visible_from: visibleFrom || null,
      visible_until: visibleUntil || null,
      active,
      discount_id: discountId || null,
    },
    { onConflict: "organization_id" },
  );

  if (error) return { error: await e("couldnTSaveThe") };

  revalidateStorefront(orgSlug);
  return { success: true };
}

export async function deleteStoreBanner(orgSlug: string) {
  const result = await getOrgForOwner(orgSlug);
  if ("error" in result) return { error: result.error };
  const { org, supabase } = result;

  await supabase.from("store_banners").delete().eq("organization_id", org.id);

  revalidateStorefront(orgSlug);
  return { success: true };
}
