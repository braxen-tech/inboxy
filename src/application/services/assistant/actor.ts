import type { SupabaseClient } from "@supabase/supabase-js";
import type { AssistantActor } from "@/lib/assistant";
import { effectiveRole } from "@/lib/permissions";
import { isPlanId, resolveEntitlements } from "@/lib/plans";

/**
 * Who is talking to the assistant, read fresh from the database (never from a cookie or the model). Every channel
 * calls this once it knows the person: the dashboard from the session, WhatsApp/Telegram from a linked number.
 * Null = not on the team any more, company removed or suspended.
 */
export async function resolveAssistantActor(
  db: SupabaseClient,
  p: { orgId?: string; orgSlug?: string; userId: string; userName?: string | null },
): Promise<AssistantActor | null> {
  let q = db
    .from("organizations")
    .select("id, slug, name, owner_user_id, subscription_plan, subscription_status, feature_overrides, suspended_at")
    .is("deleted_at", null);
  if (p.orgId) q = q.eq("id", p.orgId);
  else if (p.orgSlug) q = q.eq("slug", p.orgSlug);
  else return null;
  const { data: org } = await q.maybeSingle();
  if (!org || org.suspended_at) return null;

  const isOwner = org.owner_user_id === p.userId;
  let stored: string | null = null;
  if (!isOwner) {
    const { data } = await db
      .from("organization_members")
      .select("role")
      .eq("organization_id", org.id)
      .eq("user_id", p.userId)
      .maybeSingle();
    stored = (data?.role as string | undefined) ?? null;
  }
  const orgRole = effectiveRole(stored, isOwner);
  if (!orgRole) return null;

  return {
    orgId: org.id,
    orgSlug: org.slug,
    orgName: org.name,
    userId: p.userId,
    userName: p.userName ?? null,
    orgRole,
    planId: isPlanId(org.subscription_plan) ? org.subscription_plan : "starter",
    features: [...resolveEntitlements(org).features],
  };
}
