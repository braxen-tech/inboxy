import type { SupabaseClient } from "@supabase/supabase-js";
import { sanitizeKnowledgeBase } from "@/infrastructure/security/sanitize";
import {
  compileKnowledgeProfile,
  normalizeKnowledgeExtras,
  normalizeKnowledgeProfile,
  type KnowledgeProfile,
  type KnowledgeExtras,
  type KnowledgeService,
} from "@/lib/knowledge-profile";
import { syncInlineKnowledgeDocument } from "@/application/services/inline-knowledge";
import { getEventBus } from "@/infrastructure/events/get-event-bus";
import { toOrgId } from "@/domain/value-objects";

export const MAX_KB_CHARS = 200_000;

/** Active services, in the order the AI lists them. */
export async function loadKnowledgeServices(db: SupabaseClient, orgId: string): Promise<KnowledgeService[]> {
  const { data } = await db
    .from("services")
    .select("name, price_cents, duration_minutes, description")
    .eq("organization_id", orgId)
    .eq("active", true)
    .order("sort")
    .order("created_at");
  return (data ?? []).map((s) => ({
    name: s.name as string,
    priceCents: s.price_cents as number,
    durationMinutes: (s.duration_minutes as number | null) ?? null,
    description: (s.description as string | null) ?? null,
  }));
}

/** The text the AI reads: the agent's fields plus the services table. */
export function buildKnowledgeBase(profile: KnowledgeProfile, services: KnowledgeService[], extras: KnowledgeExtras): string {
  return sanitizeKnowledgeBase(compileKnowledgeProfile(profile, services, extras));
}

export async function indexKnowledgeBase(db: SupabaseClient, orgId: string, knowledgeBase: string): Promise<void> {
  // A long knowledge base is also indexed for search, so the AI does not receive all of it on every reply.
  await syncInlineKnowledgeDocument(db, orgId, knowledgeBase, async (documentId) => {
    await getEventBus().emit({ type: "kb.document.uploaded", payload: { orgId: toOrgId(orgId), documentId } });
  });
}

/**
 * Rebuilds organizations.knowledge_base after something it includes changed outside the agent screen
 * (a service saved in Produtos). Orgs that never used the structured form keep their free text.
 */
export async function refreshOrgKnowledgeBase(db: SupabaseClient, orgId: string): Promise<{ error?: "kbTooLong" | "failed" }> {
  const { data: org, error } = await db.from("organizations").select("knowledge_profile, knowledge_base").eq("id", orgId).maybeSingle();
  if (error) return { error: "failed" };
  if (!org) return { error: "failed" };
  // Legacy free text (written before the structured form) is left alone until the agent screen is saved.
  if (!org.knowledge_profile && (org.knowledge_base as string | null)?.trim()) return {};
  const services = await loadKnowledgeServices(db, orgId);
  const knowledgeBase = buildKnowledgeBase(
    normalizeKnowledgeProfile(org.knowledge_profile),
    services,
    normalizeKnowledgeExtras(org.knowledge_profile),
  );
  if (knowledgeBase.length > MAX_KB_CHARS) return { error: "kbTooLong" };
  const { error: updateError } = await db.from("organizations").update({ knowledge_base: knowledgeBase }).eq("id", orgId);
  if (updateError) return { error: "failed" };
  await indexKnowledgeBase(db, orgId, knowledgeBase);
  return {};
}
