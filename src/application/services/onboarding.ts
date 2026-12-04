import type { SupabaseClient } from "@supabase/supabase-js";
import { hasAgentInstructions, isIntegrationsLocked, type OnboardingState } from "@/lib/onboarding";
import { getPlan, resolveEntitlements } from "@/lib/plans";

/** What the setup checklist needs to know about a company (four small queries). */
export async function getOnboardingState(
  db: SupabaseClient,
  orgId: string,
  ownerUserId: string | null,
): Promise<Omit<OnboardingState, "hasTested">> {
  const [org, channels, calendar, members] = await Promise.all([
    db
      .from("organizations")
      .select("system_prompt, knowledge_base, subscription_plan, ai_api_key_enc, ai_key_status, feature_overrides")
      .eq("id", orgId)
      .maybeSingle(),
    db
      .from("channel_connections")
      .select("id", { count: "exact", head: true })
      .eq("organization_id", orgId)
      .eq("status", "active"),
    db.from("calendar_connections").select("status").eq("organization_id", orgId).maybeSingle(),
    db.from("organization_members").select("user_id").eq("organization_id", orgId),
  ]);
  const plan = getPlan(org.data?.subscription_plan);
  return {
    needsOwnAiKey: !plan.aiIncluded,
    hasOwnAiKey: Boolean(org.data?.ai_api_key_enc) && org.data?.ai_key_status !== "invalid",
    maxMembers: resolveEntitlements(org.data ?? {}).maxMembers,
    hasInstructions: hasAgentInstructions(org.data ?? {}),
    hasActiveChannel: (channels.count ?? 0) > 0,
    hasCalendar: calendar.data?.status === "active",
    teamSize: (members.data ?? []).filter((m) => m.user_id !== ownerUserId).length,
  };
}

export const INTEGRATIONS_LOCKED_MESSAGE =
  "Preencha as instruções da IA (Agente de IA → Instruções) antes de conectar um canal.";

/** Server-side twin of the Integrations lock: connecting a channel needs instructions first. */
export async function integrationsLockError(db: SupabaseClient, orgId: string): Promise<string | null> {
  const state = await getOnboardingState(db, orgId, null);
  return isIntegrationsLocked(state) ? INTEGRATIONS_LOCKED_MESSAGE : null;
}
