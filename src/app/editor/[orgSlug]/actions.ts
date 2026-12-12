"use server";

import { revalidateStorefront } from "@/application/services/storefront-cache";
import { getTranslations } from "next-intl/server";

import { revalidatePath } from "next/cache";
import { z } from "zod/v4";
import { getAdminClient } from "@/infrastructure/repositories/supabase-clients";
import { requireOrgAdminWithFeature } from "@/lib/authz-server";
import { hasFeature } from "@/lib/plans";
import { storePageSchema, type StorePage } from "@/lib/store-page";
import { logger } from "@/lib/logger";
import { ensureStoreChatConnection } from "@/application/services/store-assistant";

/** Translated message for a key; unknown keys (e.g. zod defaults) pass through. */
async function e(key: string, values?: Record<string, string | number>): Promise<string> {
  const t = await getTranslations("editorErrors");
  return t.has(key) ? t(key, values) : key;
}

/** Server side of the page editor: autosave the draft, publish it, discard it. */

async function editorOrg(orgSlug: string) {
  const auth = await requireOrgAdminWithFeature(orgSlug, "creator_store");
  if (!auth.ok) return { error: auth.error } as const;
  const db = getAdminClient();
  const { data: org } = await db
    .from("organizations")
    .select("id, slug, subscription_plan, subscription_status, feature_overrides, store_page_draft_updated_at")
    .eq("id", auth.org.id)
    .maybeSingle();
  if (!org) return { error: await e("companyNotFound") } as const;
  if (!hasFeature(org as Parameters<typeof hasFeature>[0], "creator_store")) {
    return { error: await e("yourPlanDoesnT") } as const;
  }
  return { org, db } as const;
}

async function firstIssue(error: z.ZodError): Promise<string> {
  const issue = error.issues[0];
  return issue ? `${issue.message}` : await e("checkThePageFields");
}

const saveSchema = z.object({
  orgSlug: z.string().trim().min(1).max(100),
  page: z.unknown(),
  /** store_page_draft_updated_at the editor last saw; null for the first save. */
  baseUpdatedAt: z.string().nullable(),
});

export type SaveDraftResult =
  | { ok: true; updatedAt: string }
  | { ok: false; error: string; conflict?: boolean };

/** Autosave. Refuses (conflict) when another tab saved after this one last loaded or saved. */
export async function saveStorePageDraft(raw: z.infer<typeof saveSchema>): Promise<SaveDraftResult> {
  const input = saveSchema.safeParse(raw);
  if (!input.success) return { ok: false, error: await e("invalidData") };
  const page = storePageSchema.safeParse(input.data.page);
  if (!page.success) return { ok: false, error: await firstIssue(page.error) };

  const res = await editorOrg(input.data.orgSlug);
  if ("error" in res) return { ok: false, error: res.error ?? await e("noAccess") };
  const { org, db } = res;

  const current = org.store_page_draft_updated_at as string | null;
  if (current && input.data.baseUpdatedAt && new Date(current).getTime() > new Date(input.data.baseUpdatedAt).getTime()) {
    return { ok: false, conflict: true, error: await e("thePageWasChanged") };
  }

  const updatedAt = new Date().toISOString();
  const { error } = await db
    .from("organizations")
    .update({ store_page_draft: page.data, store_page_draft_updated_at: updatedAt })
    .eq("id", org.id);
  if (error) {
    logger.error("Store page draft save failed", { orgId: org.id, error: error.message });
    return { ok: false, error: await e("couldnTSaveThe") };
  }
  return { ok: true, updatedAt };
}

/**
 * Publishes the given page: it becomes the public site and the draft. The older columns are kept in sync
 * because the student portal, the OG image and the chat still read them.
 */
export async function publishStorePage(raw: { orgSlug: string; page: unknown }): Promise<{ ok: true; publishedAt: string } | { ok: false; error: string }> {
  const slug = z.string().trim().min(1).max(100).safeParse(raw?.orgSlug);
  if (!slug.success) return { ok: false, error: await e("invalidData") };
  const parsed = storePageSchema.safeParse(raw.page);
  if (!parsed.success) return { ok: false, error: await firstIssue(parsed.error) };

  const res = await editorOrg(slug.data);
  if ("error" in res) return { ok: false, error: res.error ?? await e("noAccess") };
  const { org, db } = res;
  const page = parsed.data as StorePage;
  const now = new Date().toISOString();

  const { error } = await db
    .from("organizations")
    .update({
      store_page: page,
      store_page_draft: page,
      store_page_published_at: now,
      store_page_draft_updated_at: now,
      store_theme: page.theme,
      store_display_name: page.profile.displayName || null,
      store_bio: page.profile.bio || null,
      store_photo_url: page.profile.photoUrl || null,
      store_chat_enabled: page.assistant.enabled,
    })
    .eq("id", org.id);
  if (error) {
    logger.error("Store page publish failed", { orgId: org.id, error: error.message });
    return { ok: false, error: await e("couldnTPublishRight") };
  }

  await db.from("store_social_links").delete().eq("organization_id", org.id);
  const links = page.profile.socialLinks.filter((l) => l.url.trim());
  if (links.length) {
    await db
      .from("store_social_links")
      .insert(links.map((l, i) => ({ organization_id: org.id, platform: l.platform, url: l.url.trim(), position: i })));
  }

  if (page.assistant.enabled) {
    const chat = await ensureStoreChatConnection(db, org.id, page);
    if (!chat.ok) logger.error("Store page published but the AI chat could not be turned on", { orgId: org.id });
  }

  revalidateStorefront(org.slug);
  revalidatePath(`/${org.slug}/integrations`);
  return { ok: true, publishedAt: now };
}

/** Throws the draft away: the editor reloads from the published page. */
export async function discardStorePageDraft(orgSlug: string): Promise<{ ok: true } | { ok: false; error: string }> {
  const res = await editorOrg(orgSlug);
  if ("error" in res) return { ok: false, error: res.error ?? await e("noAccess") };
  const { error } = await res.db
    .from("organizations")
    .update({ store_page_draft: null, store_page_draft_updated_at: new Date().toISOString() })
    .eq("id", res.org.id);
  if (error) return { ok: false, error: await e("couldnTDiscardRight") };
  return { ok: true };
}
