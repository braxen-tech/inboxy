"use server";

import { getTranslations } from "next-intl/server";

import { revalidatePath } from "next/cache";
import { z } from "zod/v4";
import { getAdminClient } from "@/infrastructure/repositories/supabase-clients";
import { requireOrgAdminWithFeature } from "@/lib/authz-server";
import { hasFeature } from "@/lib/plans";
import type { StorePage } from "@/lib/store-page";
import { loadStorePageDraft, publishStorePageFor, saveStorePageDraftFor } from "@/application/services/store-page-draft";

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

  const res = await editorOrg(input.data.orgSlug);
  if ("error" in res) return { ok: false, error: res.error ?? await e("noAccess") };
  const r = await saveStorePageDraftFor(res.db, res.org, input.data.page, input.data.baseUpdatedAt);
  if (r.ok) return { ok: true, updatedAt: r.updatedAt };
  return { ok: false, error: await e(r.error), ...("conflict" in r && r.conflict ? { conflict: true } : {}) };
}

/** The current draft and its stamp: the editor reloads it after the assistant changed the page. */
export async function loadStorePageDraftAction(orgSlug: string): Promise<{ ok: true; page: StorePage; updatedAt: string | null } | { ok: false; error: string }> {
  const res = await editorOrg(orgSlug);
  if ("error" in res) return { ok: false, error: res.error ?? await e("noAccess") };
  const loaded = await loadStorePageDraft(res.db, res.org.id);
  if (!loaded) return { ok: false, error: await e("companyNotFound") };
  return { ok: true, page: loaded.page, updatedAt: loaded.updatedAt };
}

/** Publishes the given page: it becomes the public site and the draft. */
export async function publishStorePage(raw: { orgSlug: string; page: unknown }): Promise<{ ok: true; publishedAt: string } | { ok: false; error: string }> {
  const slug = z.string().trim().min(1).max(100).safeParse(raw?.orgSlug);
  if (!slug.success) return { ok: false, error: await e("invalidData") };

  const res = await editorOrg(slug.data);
  if ("error" in res) return { ok: false, error: res.error ?? await e("noAccess") };
  const r = await publishStorePageFor(res.db, res.org, raw.page);
  if (!r.ok) return { ok: false, error: await e(r.error) };
  revalidatePath(`/${res.org.slug}/integrations`);
  return { ok: true, publishedAt: r.publishedAt };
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
