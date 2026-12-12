"use server";

import { getTranslations } from "next-intl/server";

import { z } from "zod/v4";
import { getAdminClient } from "@/infrastructure/repositories/supabase-clients";
import { getLeadDetail, type LeadDetail } from "@/application/services/leads";
import { requireOrgAdminWithFeature, requireOrgPermission } from "@/lib/authz-server";
import { moveLeadToStage, saveLeadStages } from "@/application/services/lead-stages";
import { MAX_STAGES } from "@/lib/lead-stages";

/** Translated message for a key; unknown keys (e.g. zod defaults) pass through. */
async function e(key: string, values?: Record<string, string | number>): Promise<string> {
  const t = await getTranslations("leadErrors");
  return t.has(key) ? t(key, values) : key;
}

const schema = z.object({ orgSlug: z.string().min(1), contactId: z.uuid() });

export async function getLeadDetailAction(
  raw: z.input<typeof schema>,
): Promise<{ lead: LeadDetail } | { error: string }> {
  const parsed = schema.safeParse(raw);
  if (!parsed.success) return { error: await e("invalidLead") };
  const auth = await requireOrgPermission(parsed.data.orgSlug, "leads.read", "leads");
  if (!auth.ok) return { error: auth.error };
  const lead = await getLeadDetail(getAdminClient(), auth.org.id, parsed.data.contactId);
  if (!lead) return { error: await e("leadNotFound") };
  return { lead };
}

const moveSchema = z.object({ orgSlug: z.string().min(1), contactId: z.uuid(), stageId: z.uuid() });

/** Anyone with "leads.write" (admins and agents) can move leads between columns. */
export async function moveLeadAction(raw: z.input<typeof moveSchema>): Promise<{ success: true } | { error: string }> {
  const parsed = moveSchema.safeParse(raw);
  if (!parsed.success) return { error: await e("invalidData") };
  const auth = await requireOrgPermission(parsed.data.orgSlug, "leads.write", "leads");
  if (!auth.ok) return { error: auth.error };
  const r = await moveLeadToStage(getAdminClient(), auth.org.id, parsed.data.contactId, parsed.data.stageId);
  return r.ok ? { success: true } : { error: r.error };
}

const stagesSchema = z.object({
  orgSlug: z.string().min(1),
  stages: z
    .array(z.object({ id: z.uuid().optional(), name: z.string().trim().min(1, "everyStageNeedsA").max(40) }))
    .min(1)
    .max(MAX_STAGES),
});

/** Admins name and order the funnel columns. */
export async function saveLeadStagesAction(raw: z.input<typeof stagesSchema>): Promise<{ success: true } | { error: string }> {
  const parsed = stagesSchema.safeParse(raw);
  if (!parsed.success) return { error: await e(parsed.error.issues[0]?.message ?? "invalidData") };
  const auth = await requireOrgAdminWithFeature(parsed.data.orgSlug, "leads");
  if (!auth.ok) return { error: auth.error };
  const r = await saveLeadStages(getAdminClient(), auth.org.id, parsed.data.stages);
  return r.ok ? { success: true } : { error: r.error };
}
