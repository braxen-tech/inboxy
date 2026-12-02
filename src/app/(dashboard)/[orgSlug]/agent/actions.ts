"use server";

import { getAdminClient } from "@/infrastructure/repositories/supabase-clients";
import { revalidatePath } from "next/cache";
import { scheduleTelemetryFlush } from "@/lib/schedule-telemetry-flush";
import { normalizeFollowupIdleMinutes } from "@/lib/followup-idle-options";
import { requireOrgAdminById } from "@/lib/authz-server";
import { sanitizeKnowledgeBase } from "@/infrastructure/security/sanitize";
import { compileKnowledgeProfile, normalizeKnowledgeProfile } from "@/lib/knowledge-profile";

export async function updateAgentSettings(
  orgId: string,
  orgSlug: string,
  settings: {
    systemPrompt: string;
    followupEnabled?: boolean;
    followupIdleMinutes?: number;
  },
) {
  scheduleTelemetryFlush();
  // Server actions are public endpoints: always check the caller administers this org.
  const auth = await requireOrgAdminById(orgSlug, orgId);
  if (!auth.ok) return { error: auth.error };
  const db = getAdminClient();

  const updatePayload: Record<string, unknown> = {
    system_prompt: settings.systemPrompt,
  };

  if (settings.followupEnabled !== undefined) {
    updatePayload.followup_enabled = settings.followupEnabled;
  }

  if (settings.followupIdleMinutes !== undefined) {
    updatePayload.followup_idle_minutes = normalizeFollowupIdleMinutes(settings.followupIdleMinutes);
  }

  const { error } = await db
    .from("organizations")
    .update(updatePayload)
    .eq("id", orgId);

  if (error) return { error: error.message };

  revalidatePath(`/${orgSlug}/agent`);
  return { success: true };
}

const MAX_KB_CHARS = 200_000;

/** Saves the guided business-information fields and compiles them into the agent's knowledge text. */
export async function saveKnowledgeProfile(orgId: string, orgSlug: string, input: Record<string, string>) {
  scheduleTelemetryFlush();
  const auth = await requireOrgAdminById(orgSlug, orgId);
  if (!auth.ok) return { error: auth.error };

  const profile = normalizeKnowledgeProfile(input);
  const knowledgeBase = sanitizeKnowledgeBase(compileKnowledgeProfile(profile));
  if (knowledgeBase.length > MAX_KB_CHARS) {
    return { error: `O conteúdo passou do limite de ${MAX_KB_CHARS.toLocaleString("pt-BR")} caracteres.` };
  }

  const { error } = await getAdminClient()
    .from("organizations")
    .update({ knowledge_profile: profile, knowledge_base: knowledgeBase })
    .eq("id", orgId);
  if (error) return { error: error.message };

  revalidatePath(`/${orgSlug}/agent`);
  return { success: true };
}
