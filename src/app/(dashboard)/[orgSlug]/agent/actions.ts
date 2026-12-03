"use server";

import { z } from "zod/v4";
import { revalidatePath } from "next/cache";
import { getAdminClient } from "@/infrastructure/repositories/supabase-clients";
import { scheduleTelemetryFlush } from "@/lib/schedule-telemetry-flush";
import { normalizeFollowupIdleMinutes } from "@/lib/followup-idle-options";
import { requireOrgAdminById } from "@/lib/authz-server";
import { sanitizeKnowledgeBase } from "@/infrastructure/security/sanitize";
import { compileKnowledgeProfile, normalizeKnowledgeProfile } from "@/lib/knowledge-profile";

const MAX_KB_CHARS = 200_000;
const MAX_PROMPT_CHARS = 20_000;
const MAX_PAYMENT_RULES_CHARS = 4_000;

const InstructionsInput = z.object({
  systemPrompt: z.string().max(MAX_PROMPT_CHARS, "As instruções de atendimento estão longas demais."),
  knowledge: z.record(z.string(), z.string()),
  paymentRules: z.string().max(MAX_PAYMENT_RULES_CHARS, "As regras de cobrança estão longas demais."),
  followupEnabled: z.boolean(),
  followupIdleMinutes: z.number().int(),
});

export type AgentInstructionsInput = z.infer<typeof InstructionsInput>;

/** Saves everything on the "Instruções" tab in one go: how to answer, business info, payment rules, follow-up. */
export async function saveAgentInstructions(orgId: string, orgSlug: string, input: AgentInstructionsInput) {
  scheduleTelemetryFlush();
  // Server actions are public endpoints: always check the caller administers this org.
  const auth = await requireOrgAdminById(orgSlug, orgId);
  if (!auth.ok) return { error: auth.error };

  const parsed = InstructionsInput.safeParse(input);
  if (!parsed.success) return { error: parsed.error.issues[0]?.message ?? "Dados inválidos." };
  const v = parsed.data;

  const profile = normalizeKnowledgeProfile(v.knowledge);
  const knowledgeBase = sanitizeKnowledgeBase(compileKnowledgeProfile(profile));
  if (knowledgeBase.length > MAX_KB_CHARS) {
    return { error: `As informações do negócio passaram do limite de ${MAX_KB_CHARS.toLocaleString("pt-BR")} caracteres.` };
  }

  const { error } = await getAdminClient()
    .from("organizations")
    .update({
      system_prompt: v.systemPrompt,
      knowledge_profile: profile,
      knowledge_base: knowledgeBase,
      payment_rules: v.paymentRules.trim() || null,
      followup_enabled: v.followupEnabled,
      followup_idle_minutes: normalizeFollowupIdleMinutes(v.followupIdleMinutes),
    })
    .eq("id", orgId);
  if (error) return { error: "Não foi possível salvar. Tente de novo." };

  revalidatePath(`/${orgSlug}/agent`);
  return { success: true };
}
