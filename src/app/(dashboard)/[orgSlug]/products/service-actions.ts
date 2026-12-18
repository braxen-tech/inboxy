"use server";

import { getTranslations } from "next-intl/server";
import { revalidatePath } from "next/cache";
import { z } from "zod/v4";
import { getAdminClient } from "@/infrastructure/repositories/supabase-clients";
import { requireOrgAdminWithFeature } from "@/lib/authz-server";
import { scheduleTelemetryFlush } from "@/lib/schedule-telemetry-flush";
import type { ServiceFormValues } from "@/lib/form-schemas";
import { saveServiceFor } from "@/application/services/service-offerings";
import { refreshOrgKnowledgeBase } from "@/application/services/knowledge-sync";

async function e(key: string, values?: Record<string, string | number>): Promise<string> {
  const t = await getTranslations("serviceErrors");
  return t.has(key) ? t(key, values) : key;
}

function revalidate(orgSlug: string) {
  revalidatePath(`/${orgSlug}/products`);
  revalidatePath(`/${orgSlug}/agent`);
}

/** Creates or updates one service (sold by the AI in the chat), then refreshes what the AI knows. */
export async function saveService(orgSlug: string, input: ServiceFormValues & { id?: string }) {
  scheduleTelemetryFlush();
  const auth = await requireOrgAdminWithFeature(orgSlug);
  if (!auth.ok) return { error: auth.error };
  const r = await saveServiceFor(getAdminClient(), auth.org.id, input);
  if (!r.ok) return { error: await e(r.error, r.values) };
  revalidate(orgSlug);
  if (r.warning) return { success: true as const, warning: await e(r.warning) };
  return { success: true as const };
}

/**
 * Removes a service from the list and from what the AI offers. Soft delete (active = false), so past
 * charges keep their service.
 */
export async function removeService(orgSlug: string, serviceId: string) {
  scheduleTelemetryFlush();
  const auth = await requireOrgAdminWithFeature(orgSlug);
  if (!auth.ok) return { error: auth.error };
  if (!z.uuid().safeParse(serviceId).success) return { error: await e("invalidData") };
  const db = getAdminClient();
  const { error } = await db
    .from("services")
    .update({ active: false })
    .eq("id", serviceId)
    .eq("organization_id", auth.org.id);
  if (error) return { error: await e("saveFailed") };
  await refreshOrgKnowledgeBase(db, auth.org.id);
  revalidate(orgSlug);
  return { success: true as const };
}
