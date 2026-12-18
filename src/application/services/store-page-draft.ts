import type { SupabaseClient } from "@supabase/supabase-js";
import { loadStorePage } from "@/application/services/storefront";
import { revalidateStorefront } from "@/application/services/storefront-cache";
import { ensureStoreChatConnection } from "@/application/services/store-assistant";
import { logger } from "@/lib/logger";
import { fail, type Outcome } from "@/lib/outcome";
import { storePageSchema, type StorePage } from "@/lib/store-page";
import { applyPageAction, type PageAction } from "@/lib/store-page-editor";

/**
 * The store page the creator edits (draft) and the one visitors see (published), shared by the page editor and the
 * assistant. Error keys of "editorErrors".
 */

const PAGE_ORG_COLUMNS = "id, slug, name, store_display_name, store_bio, store_photo_url, store_theme, store_sections, store_page, store_page_draft_updated_at";

/** The draft the editor would open (published page or legacy columns when there is no draft) and its stamp. */
export async function loadStorePageDraft(
  db: SupabaseClient,
  orgId: string,
): Promise<{ page: StorePage; updatedAt: string | null; slug: string } | null> {
  const { data: org } = await db.from("organizations").select(PAGE_ORG_COLUMNS).eq("id", orgId).maybeSingle();
  if (!org) return null;
  const page = await loadStorePage(db, org as Parameters<typeof loadStorePage>[1], "draft");
  return { page, updatedAt: (org.store_page_draft_updated_at as string | null) ?? null, slug: org.slug as string };
}

/**
 * Saves the draft. With `baseUpdatedAt`, refuses (conflict) when someone saved after that stamp, so two editors
 * never overwrite each other silently.
 */
export async function saveStorePageDraftFor(
  db: SupabaseClient,
  org: { id: string; store_page_draft_updated_at?: string | null },
  rawPage: unknown,
  baseUpdatedAt: string | null,
): Promise<Outcome<{ updatedAt: string }> | { ok: false; error: string; conflict: true }> {
  const page = storePageSchema.safeParse(rawPage);
  if (!page.success) return fail(page.error.issues[0]?.message ?? "checkThePageFields");

  const current = org.store_page_draft_updated_at ?? null;
  if (current && baseUpdatedAt && new Date(current).getTime() > new Date(baseUpdatedAt).getTime()) {
    return { ok: false, conflict: true, error: "thePageWasChanged" };
  }

  const updatedAt = new Date().toISOString();
  const { error } = await db
    .from("organizations")
    .update({ store_page_draft: page.data, store_page_draft_updated_at: updatedAt })
    .eq("id", org.id);
  if (error) {
    logger.error("Store page draft save failed", { orgId: org.id, error: error.message });
    return fail("couldnTSaveThe");
  }
  return { ok: true, updatedAt };
}

/** Applies editor actions to the current draft and saves it (the assistant's way of editing the page). */
export async function editStorePageDraft(db: SupabaseClient, orgId: string, actions: PageAction[]): Promise<Outcome<{ updatedAt: string; page: StorePage }>> {
  const loaded = await loadStorePageDraft(db, orgId);
  if (!loaded) return fail("companyNotFound");
  const page = actions.reduce(applyPageAction, loaded.page);
  const saved = await saveStorePageDraftFor(db, { id: orgId, store_page_draft_updated_at: loaded.updatedAt }, page, loaded.updatedAt);
  if (!saved.ok) return fail(saved.error);
  return { ok: true, updatedAt: saved.updatedAt, page };
}

/**
 * Publishes the given page: it becomes the public site and the draft. The older columns are kept in sync because the
 * student portal, the OG image and the chat still read them.
 */
export async function publishStorePageFor(db: SupabaseClient, org: { id: string; slug: string }, rawPage: unknown): Promise<Outcome<{ publishedAt: string }>> {
  const parsed = storePageSchema.safeParse(rawPage);
  if (!parsed.success) return fail(parsed.error.issues[0]?.message ?? "checkThePageFields");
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
    return fail("couldnTPublishRight");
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
  return { ok: true, publishedAt: now };
}
