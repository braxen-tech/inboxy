"use server";

import { revalidatePath } from "next/cache";
import { z } from "zod/v4";
import { getAdminClient } from "@/infrastructure/repositories/supabase-clients";
import { requireOrgAdminWithModule } from "@/lib/authz-server";
import { hasFeature } from "@/lib/plans";
import { storePageSchema, type StorePage } from "@/lib/store-page";
import { logger } from "@/lib/logger";
import { ensureStoreChatConnection } from "@/application/services/store-assistant";

/** Server side of the page editor: autosave the draft, publish it, discard it. */

async function editorOrg(orgSlug: string) {
  const auth = await requireOrgAdminWithModule(orgSlug, "criador");
  if (!auth.ok) return { error: auth.error } as const;
  const db = getAdminClient();
  const { data: org } = await db
    .from("organizations")
    .select("id, slug, subscription_plan, subscription_status, feature_overrides, modules, store_page_draft_updated_at")
    .eq("id", auth.org.id)
    .maybeSingle();
  if (!org) return { error: "Empresa não encontrada." } as const;
  if (!hasFeature(org as Parameters<typeof hasFeature>[0], "creator_store")) {
    return { error: "Seu plano não inclui a loja." } as const;
  }
  return { org, db } as const;
}

function firstIssue(error: z.ZodError): string {
  const issue = error.issues[0];
  return issue ? `${issue.message}` : "Confira os campos da página.";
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
  if (!input.success) return { ok: false, error: "Dados inválidos." };
  const page = storePageSchema.safeParse(input.data.page);
  if (!page.success) return { ok: false, error: firstIssue(page.error) };

  const res = await editorOrg(input.data.orgSlug);
  if ("error" in res) return { ok: false, error: res.error ?? "Sem acesso." };
  const { org, db } = res;

  const current = org.store_page_draft_updated_at as string | null;
  if (current && input.data.baseUpdatedAt && new Date(current).getTime() > new Date(input.data.baseUpdatedAt).getTime()) {
    return { ok: false, conflict: true, error: "A página foi alterada em outra aba. Recarregue para ver a versão mais nova." };
  }

  const updatedAt = new Date().toISOString();
  const { error } = await db
    .from("organizations")
    .update({ store_page_draft: page.data, store_page_draft_updated_at: updatedAt })
    .eq("id", org.id);
  if (error) {
    logger.error("Store page draft save failed", { orgId: org.id, error: error.message });
    return { ok: false, error: "Não foi possível salvar o rascunho. Tente de novo." };
  }
  return { ok: true, updatedAt };
}

/**
 * Publishes the given page: it becomes the public site and the draft. The older columns are kept in sync
 * because the student portal, the OG image and the chat still read them.
 */
export async function publishStorePage(raw: { orgSlug: string; page: unknown }): Promise<{ ok: true; publishedAt: string } | { ok: false; error: string }> {
  const slug = z.string().trim().min(1).max(100).safeParse(raw?.orgSlug);
  if (!slug.success) return { ok: false, error: "Dados inválidos." };
  const parsed = storePageSchema.safeParse(raw.page);
  if (!parsed.success) return { ok: false, error: firstIssue(parsed.error) };

  const res = await editorOrg(slug.data);
  if ("error" in res) return { ok: false, error: res.error ?? "Sem acesso." };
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
    return { ok: false, error: "Não foi possível publicar agora. Tente de novo." };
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

  revalidatePath(`/s/${org.slug}`, "layout");
  revalidatePath(`/${org.slug}/integrations`);
  return { ok: true, publishedAt: now };
}

/** Throws the draft away: the editor reloads from the published page. */
export async function discardStorePageDraft(orgSlug: string): Promise<{ ok: true } | { ok: false; error: string }> {
  const res = await editorOrg(orgSlug);
  if ("error" in res) return { ok: false, error: res.error ?? "Sem acesso." };
  const { error } = await res.db
    .from("organizations")
    .update({ store_page_draft: null, store_page_draft_updated_at: new Date().toISOString() })
    .eq("id", res.org.id);
  if (error) return { ok: false, error: "Não foi possível descartar agora." };
  return { ok: true };
}
