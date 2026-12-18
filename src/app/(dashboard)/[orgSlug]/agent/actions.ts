"use server";

import { getTranslations } from "next-intl/server";

import { revalidatePath } from "next/cache";
import { getAdminClient } from "@/infrastructure/repositories/supabase-clients";
import { scheduleTelemetryFlush } from "@/lib/schedule-telemetry-flush";
import { requireOrgAdminById } from "@/lib/authz-server";
import { saveAgentInstructionsFor, type AgentInstructions } from "@/application/services/agent-instructions";

/** Translated message for a key; unknown keys (e.g. zod defaults) pass through. */
async function e(key: string, values?: Record<string, string | number>): Promise<string> {
  const t = await getTranslations("agentErrors");
  return t.has(key) ? t(key, values) : key;
}

export type AgentInstructionsInput = AgentInstructions;

/**
 * Saves the whole "Instruções" tab in one go: business info, how the AI answers, payment rules and
 * follow-up. The services (edited in Produtos) are written into the same text the AI reads.
 */
export async function saveAgentInstructions(orgId: string, orgSlug: string, input: AgentInstructionsInput) {
  scheduleTelemetryFlush();
  // Server actions are public endpoints: always check the caller administers this org.
  const auth = await requireOrgAdminById(orgSlug, orgId);
  if (!auth.ok) return { error: auth.error };

  const r = await saveAgentInstructionsFor(getAdminClient(), orgId, input);
  if (!r.ok) return { error: await e(r.error, r.values) };

  revalidatePath(`/${orgSlug}/agent`);
  return { success: true as const };
}
