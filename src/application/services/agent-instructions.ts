import type { SupabaseClient } from "@supabase/supabase-js";
import { z } from "zod/v4";
import { normalizeFollowupIdleMinutes } from "@/lib/followup-idle-options";
import {
  AGENT_TONES,
  FAQ_ANSWER_MAX_CHARS,
  FAQ_QUESTION_MAX_CHARS,
  MAX_FAQ_ITEMS,
  initialKnowledgeProfile,
  normalizeKnowledgeExtras,
  normalizeKnowledgeProfile,
} from "@/lib/knowledge-profile";
import { parseLeadCapture } from "@/lib/lead-capture";
import { fail, type Outcome } from "@/lib/outcome";
import { MAX_KB_CHARS, buildKnowledgeBase, indexKnowledgeBase, loadKnowledgeServices } from "@/application/services/knowledge-sync";

export const MAX_PROMPT_CHARS = 20_000;
export const MAX_PAYMENT_RULES_CHARS = 4_000;

/** The whole "Instruções" tab. Error messages are keys of "agentErrors". */
export const agentInstructionsSchema = z.object({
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

export type AgentInstructions = z.infer<typeof agentInstructionsSchema>;

/** What the "Instruções" tab shows today, in the shape `saveAgentInstructionsFor` takes. */
export async function loadAgentInstructions(db: SupabaseClient, orgId: string): Promise<AgentInstructions | null> {
  const { data: org } = await db
    .from("organizations")
    .select("system_prompt, knowledge_profile, knowledge_base, payment_rules, followup_enabled, followup_idle_minutes, lead_capture")
    .eq("id", orgId)
    .maybeSingle();
  if (!org) return null;
  const extras = normalizeKnowledgeExtras(org.knowledge_profile);
  return {
    systemPrompt: (org.system_prompt as string | null) ?? "",
    knowledge: initialKnowledgeProfile(org.knowledge_profile, org.knowledge_base as string | null) as Record<string, string>,
    tone: extras.tone ?? null,
    faq: extras.faq ?? [],
    paymentRules: (org.payment_rules as string | null) ?? "",
    followupEnabled: (org.followup_enabled as boolean | null) ?? false,
    followupIdleMinutes: (org.followup_idle_minutes as number | null) ?? 60,
    leadCapture: parseLeadCapture(org.lead_capture),
  };
}

/**
 * Saves the "Instruções" tab: business info, how the AI answers, payment rules and follow-up. The services (edited
 * in Produtos) are written into the same text the AI reads, which is then indexed for search.
 */
export async function saveAgentInstructionsFor(db: SupabaseClient, orgId: string, input: unknown): Promise<Outcome> {
  const parsed = agentInstructionsSchema.safeParse(input);
  if (!parsed.success) return fail(parsed.error.issues[0]?.message ?? "invalidData");
  const v = parsed.data;

  const profile = normalizeKnowledgeProfile(v.knowledge);
  const extras = normalizeKnowledgeExtras({ tone: v.tone, faq: v.faq });
  const knowledgeBase = buildKnowledgeBase(profile, await loadKnowledgeServices(db, orgId), extras);
  if (knowledgeBase.length > MAX_KB_CHARS) return fail("kbTooLong", { max: MAX_KB_CHARS });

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
  if (error) return fail("couldnTSaveTry");

  await indexKnowledgeBase(db, orgId, knowledgeBase);
  return { ok: true };
}
