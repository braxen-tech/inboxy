"use server";

import { z } from "zod/v4";
import { getAdminClient } from "@/infrastructure/repositories/supabase-clients";
import { getLeadDetail, type LeadDetail } from "@/application/services/leads";
import { requireOrgMemberWithModule } from "@/lib/authz-server";

const schema = z.object({ orgSlug: z.string().min(1), contactId: z.uuid() });

export async function getLeadDetailAction(
  raw: z.input<typeof schema>,
): Promise<{ lead: LeadDetail } | { error: string }> {
  const parsed = schema.safeParse(raw);
  if (!parsed.success) return { error: "Lead inválido." };
  const auth = await requireOrgMemberWithModule(parsed.data.orgSlug, "atendimento");
  if (!auth.ok) return { error: auth.error };
  const lead = await getLeadDetail(getAdminClient(), auth.org.id, parsed.data.contactId);
  if (!lead) return { error: "Lead não encontrado." };
  return { lead };
}
