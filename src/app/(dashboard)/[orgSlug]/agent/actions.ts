"use server";

import { getTranslations } from "next-intl/server";

import { z } from "zod/v4";
import { revalidatePath } from "next/cache";
import { getAdminClient } from "@/infrastructure/repositories/supabase-clients";
import { scheduleTelemetryFlush } from "@/lib/schedule-telemetry-flush";
import { normalizeFollowupIdleMinutes } from "@/lib/followup-idle-options";
import { requireOrgAdminById } from "@/lib/authz-server";
import {
  AGENT_TONES,
  FAQ_ANSWER_MAX_CHARS,
  FAQ_QUESTION_MAX_CHARS,
  MAX_FAQ_ITEMS,
  normalizeKnowledgeExtras,
  normalizeKnowledgeProfile,
} from "@/lib/knowledge-profile";
import { MAX_KB_CHARS, buildKnowledgeBase, indexKnowledgeBase, loadKnowledgeServices } from "./knowledge-sync";

/** Translated message for a key; unknown keys (e.g. zod defaults) pass through. */
async function e(key: string, values?: Record<string, string | number>): Promise<string> {
  const t = await getTranslations("agentErrors");
  return t.has(key) ? t(key, values) : key;
}

const MAX_PROMPT_CHARS = 20_000;
const MAX_PAYMENT_RULES_CHARS = 4_000;

const InstructionsInput = z.object({
  systemPrompt: z.string().max(MAX_PROMPT_CHARS, "promptTooLong"),
  knowledge: z.record(z.string(), z.string()),
  tone: z.enum(AGENT_TONES).nullable(),
  faq: z
    .array(z.object({ q: z.string().max(FAQ_QUESTION_MAX_CHARS), a: z.string().max(FAQ_ANSWER_MAX_CHARS) }))
    .max(MAX_FAQ_ITEMS, "tooManyQuestions"),
  paymentRules: z.string().max(MAX_PAYMENT_RULES_CHARS, "thePaymentRulesAre"),
  followupEnabled: z.boolean(),
  followupIdleMinutes: z.number().int(),
  leadCapture: z.object({ enabled: z.boolean(), askEmail: z.boolean(), askPhone: z.boolean() }),
});

export type AgentInstructionsInput = z.infer<typeof InstructionsInput>;

/**
 * Saves the whole "Instruções" tab in one go: business info, how the AI answers, payment rules and
 * follow-up. The services (edited in Produtos) are written into the same text the AI reads.
 */
export async function saveAgentInstructions(orgId: string, orgSlug: string, input: AgentInstructionsInput) {
  scheduleTelemetryFlush();
  // Server actions are public endpoints: always check the caller administers this org.
  const auth = await requireOrgAdminById(orgSlug, orgId);
  if (!auth.ok) return { error: auth.error };

  const parsed = InstructionsInput.safeParse(input);
  if (!parsed.success) return { error: await e(parsed.error.issues[0]?.message ?? "invalidData") };
  const v = parsed.data;
  const db = getAdminClient();

  const profile = normalizeKnowledgeProfile(v.knowledge);
  const extras = normalizeKnowledgeExtras({ tone: v.tone, faq: v.faq });
  const knowledgeBase = buildKnowledgeBase(profile, await loadKnowledgeServices(db, orgId), extras);
  if (knowledgeBase.length > MAX_KB_CHARS) {
    return { error: await e("kbTooLong", { max: MAX_KB_CHARS }) };
  }

  const { error } = await db
    .from("organizations")
    .update({
      system_prompt: v.systemPrompt,
      knowledge_profile: { ...profile, ...extras },
      knowledge_base: knowledgeBase,
      payment_rules: v.paymentRules.trim() || null,
      followup_enabled: v.followupEnabled,
      followup_idle_minutes: normalizeFollowupIdleMinutes(v.followupIdleMinutes),
      lead_capture: v.leadCapture,
    })
    .eq("id", orgId);
  if (error) return { error: await e("couldnTSaveTry") };

  await indexKnowledgeBase(db, orgId, knowledgeBase);

  revalidatePath(`/${orgSlug}/agent`);
  return { success: true as const };
}
