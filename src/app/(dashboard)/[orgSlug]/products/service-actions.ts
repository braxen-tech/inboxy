"use server";

import { getTranslations } from "next-intl/server";
import { revalidatePath } from "next/cache";
import { z } from "zod/v4";
import { getAdminClient } from "@/infrastructure/repositories/supabase-clients";
import { requireOrgAdminWithFeature } from "@/lib/authz-server";
import { scheduleTelemetryFlush } from "@/lib/schedule-telemetry-flush";
import { serviceSchema, type ServiceFormValues } from "@/lib/form-schemas";
import { refreshOrgKnowledgeBase } from "../agent/knowledge-sync";

async function e(key: string, values?: Record<string, string | number>): Promise<string> {
  const t = await getTranslations("serviceErrors");
  return t.has(key) ? t(key, values) : key;
}

const MAX_SERVICES = 100;

function revalidate(orgSlug: string) {
  revalidatePath(`/${orgSlug}/products`);
  revalidatePath(`/${orgSlug}/agent`);
}

/** Creates or updates one service (sold by the AI in the chat), then refreshes what the AI knows. */
export async function saveService(orgSlug: string, input: ServiceFormValues & { id?: string }) {
  scheduleTelemetryFlush();
  const auth = await requireOrgAdminWithFeature(orgSlug);
  if (!auth.ok) return { error: auth.error };
  const parsed = serviceSchema.extend({ id: z.uuid().optional() }).safeParse(input);
  if (!parsed.success) return { error: await e(parsed.error.issues[0]?.message ?? "invalidData") };
  const v = parsed.data;
  const orgId = auth.org.id;
  const db = getAdminClient();

  const row = {
    name: v.name,
    price_cents: v.priceCents,
    duration_minutes: v.durationMinutes,
    capacity: v.capacity,
    description: v.description || null,
    active: true,
  };
  if (v.id) {
    const { error } = await db.from("services").update(row).eq("id", v.id).eq("organization_id", orgId).eq("active", true);
    if (error) return { error: await e("saveFailed") };
  } else {
    const { count } = await db
      .from("services")
      .select("id", { count: "exact", head: true })
      .eq("organization_id", orgId)
      .eq("active", true);
    if ((count ?? 0) >= MAX_SERVICES) return { error: await e("tooMany", { max: MAX_SERVICES }) };
    const { data: last } = await db
      .from("services")
      .select("sort")
      .eq("organization_id", orgId)
      .order("sort", { ascending: false })
      .limit(1)
      .maybeSingle();
    const { error } = await db
      .from("services")
      .insert({ ...row, organization_id: orgId, sort: ((last?.sort as number | undefined) ?? -1) + 1 });
    if (error) return { error: await e("saveFailed") };
  }

  const refreshed = await refreshOrgKnowledgeBase(db, orgId);
  revalidate(orgSlug);
  if (refreshed.error === "kbTooLong") return { success: true as const, warning: await e("kbTooLong") };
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
