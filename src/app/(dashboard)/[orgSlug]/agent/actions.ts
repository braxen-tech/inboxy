"use server";

import { getTranslations } from "next-intl/server";

import { z } from "zod/v4";
import { revalidatePath } from "next/cache";
import { getAdminClient } from "@/infrastructure/repositories/supabase-clients";
import { scheduleTelemetryFlush } from "@/lib/schedule-telemetry-flush";
import { normalizeFollowupIdleMinutes } from "@/lib/followup-idle-options";
import { requireOrgAdminById } from "@/lib/authz-server";
import { sanitizeKnowledgeBase } from "@/infrastructure/security/sanitize";
import {
  AGENT_TONES,
  FAQ_ANSWER_MAX_CHARS,
  FAQ_QUESTION_MAX_CHARS,
  MAX_FAQ_ITEMS,
  compileKnowledgeProfile,
  normalizeKnowledgeExtras,
  normalizeKnowledgeProfile,
} from "@/lib/knowledge-profile";
import { syncInlineKnowledgeDocument } from "@/application/services/inline-knowledge";
import { getEventBus } from "@/infrastructure/events/get-event-bus";
import { toOrgId } from "@/domain/value-objects";

/** Translated message for a key; unknown keys (e.g. zod defaults) pass through. */
async function e(key: string, values?: Record<string, string | number>): Promise<string> {
  const t = await getTranslations("agentErrors");
  return t.has(key) ? t(key, values) : key;
}

const MAX_KB_CHARS = 200_000;
const MAX_PROMPT_CHARS = 20_000;
const MAX_PAYMENT_RULES_CHARS = 4_000;
const MAX_SERVICES = 100;

const ServiceInput = z.object({
  id: z.uuid().optional(),
  name: z.string().trim().min(1, "giveEachServiceA").max(120, "serviceNameIsToo"),
  priceCents: z.number().int().min(100, "theMinimumPriceFor").max(10_000_000),
  durationMinutes: z.number().int().min(5, "theMinimumLengthIs").max(720, "theMaximumLengthIs").nullable(),
  capacity: z.number().int().min(1, "customersPerTimeSlot").max(100, "customersPerTimeSlot2").nullable(),
  description: z.string().trim().max(500),
});

const InstructionsInput = z.object({
  systemPrompt: z.string().max(MAX_PROMPT_CHARS, "promptTooLong"),
  knowledge: z.record(z.string(), z.string()),
  tone: z.enum(AGENT_TONES).nullable(),
  faq: z
    .array(z.object({ q: z.string().max(FAQ_QUESTION_MAX_CHARS), a: z.string().max(FAQ_ANSWER_MAX_CHARS) }))
    .max(MAX_FAQ_ITEMS, "tooManyQuestions"),
  services: z.array(ServiceInput).max(MAX_SERVICES, "tooManyServices"),
  paymentRules: z.string().max(MAX_PAYMENT_RULES_CHARS, "thePaymentRulesAre"),
  followupEnabled: z.boolean(),
  followupIdleMinutes: z.number().int(),
  leadCapture: z.object({ enabled: z.boolean(), askEmail: z.boolean(), askPhone: z.boolean() }),
});

export type AgentInstructionsInput = z.infer<typeof InstructionsInput>;
export type AgentServiceInput = z.infer<typeof ServiceInput>;

/**
 * Saves the whole "Instruções" tab in one go: business info, the services table, how the AI answers,
 * payment rules and follow-up. The services table is also written into the text the AI reads.
 */
export async function saveAgentInstructions(orgId: string, orgSlug: string, input: AgentInstructionsInput) {
  scheduleTelemetryFlush();
  // Server actions are public endpoints: always check the caller administers this org.
  const auth = await requireOrgAdminById(orgSlug, orgId);
  if (!auth.ok) return { error: auth.error };

  const parsed = InstructionsInput.safeParse(input);
  if (!parsed.success) return { error: await e(parsed.error.issues[0]?.message ?? "invalidData", { max: MAX_SERVICES }) };
  const v = parsed.data;
  const db = getAdminClient();

  const profile = normalizeKnowledgeProfile(v.knowledge);
  const extras = normalizeKnowledgeExtras({ tone: v.tone, faq: v.faq });
  const knowledgeBase = sanitizeKnowledgeBase(compileKnowledgeProfile(profile, v.services, extras));
  if (knowledgeBase.length > MAX_KB_CHARS) {
    return { error: await e("kbTooLong", { max: MAX_KB_CHARS }) };
  }

  // Services: update the ones kept, add the new ones, retire the removed ones (soft delete keeps old orders intact).
  const { data: existing, error: listError } = await db
    .from("services")
    .select("id")
    .eq("organization_id", orgId)
    .eq("active", true);
  if (listError) return { error: await e("couldnTSaveThe") };
  const existingIds = new Set((existing ?? []).map((r) => r.id as string));
  const keptIds = new Set<string>();
  /** Id of each service in the order sent, so the form can keep editing the same rows (autosave). */
  const serviceIds: string[] = [];

  for (const [index, s] of v.services.entries()) {
    const row = {
      name: s.name,
      price_cents: s.priceCents,
      duration_minutes: s.durationMinutes,
      capacity: s.capacity,
      description: s.description || null,
      sort: index,
      active: true,
    };
    if (s.id && existingIds.has(s.id)) {
      const { error } = await db.from("services").update(row).eq("id", s.id).eq("organization_id", orgId);
      if (error) return { error: await e("serviceSaveFailed", { name: s.name }) };
      keptIds.add(s.id);
      serviceIds.push(s.id);
    } else {
      const { data: created, error } = await db
        .from("services")
        .insert({ ...row, organization_id: orgId })
        .select("id")
        .single();
      if (error || !created) return { error: await e("serviceSaveFailed", { name: s.name }) };
      keptIds.add(created.id as string);
      serviceIds.push(created.id as string);
    }
  }
  const removed = [...existingIds].filter((id) => !keptIds.has(id));
  if (removed.length) {
    const { error } = await db.from("services").update({ active: false }).in("id", removed).eq("organization_id", orgId);
    if (error) return { error: await e("couldnTRemoveThe") };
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

  // A long knowledge base is also indexed for search, so the AI does not receive all of it on every reply.
  await syncInlineKnowledgeDocument(db, orgId, knowledgeBase, async (documentId) => {
    await getEventBus().emit({ type: "kb.document.uploaded", payload: { orgId: toOrgId(orgId), documentId } });
  });

  revalidatePath(`/${orgSlug}/agent`);
  return { success: true as const, serviceIds };
}
