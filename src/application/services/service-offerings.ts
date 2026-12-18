import type { SupabaseClient } from "@supabase/supabase-js";
import { z } from "zod/v4";
import { serviceSchema } from "@/lib/form-schemas";
import { fail, type Outcome } from "@/lib/outcome";
import { refreshOrgKnowledgeBase } from "@/application/services/knowledge-sync";

/** Services (sessions, appointments) the AI sells in the chat. Error keys of "serviceErrors". */
export const MAX_SERVICES = 100;

export const saveServiceSchema = serviceSchema.extend({ id: z.uuid().optional() });

/** Creates or updates one service, then refreshes what the AI knows. `warning` when the knowledge text is too long. */
export async function saveServiceFor(
  db: SupabaseClient,
  orgId: string,
  input: unknown,
): Promise<Outcome<{ id: string; warning?: "kbTooLong" }>> {
  const parsed = saveServiceSchema.safeParse(input);
  if (!parsed.success) return fail(parsed.error.issues[0]?.message ?? "invalidData");
  const v = parsed.data;

  const row = {
    name: v.name,
    price_cents: v.priceCents,
    duration_minutes: v.durationMinutes,
    capacity: v.capacity,
    description: v.description || null,
    active: true,
  };
  let id = v.id;
  if (id) {
    const { data, error } = await db
      .from("services")
      .update(row)
      .eq("id", id)
      .eq("organization_id", orgId)
      .eq("active", true)
      .select("id")
      .maybeSingle();
    if (error) return fail("saveFailed");
    if (!data) return fail("notFound");
  } else {
    const { count } = await db
      .from("services")
      .select("id", { count: "exact", head: true })
      .eq("organization_id", orgId)
      .eq("active", true);
    if ((count ?? 0) >= MAX_SERVICES) return fail("tooMany", { max: MAX_SERVICES });
    const { data: last } = await db
      .from("services")
      .select("sort")
      .eq("organization_id", orgId)
      .order("sort", { ascending: false })
      .limit(1)
      .maybeSingle();
    const { data, error } = await db
      .from("services")
      .insert({ ...row, organization_id: orgId, sort: ((last?.sort as number | undefined) ?? -1) + 1 })
      .select("id")
      .single();
    if (error || !data) return fail("saveFailed");
    id = data.id as string;
  }

  const refreshed = await refreshOrgKnowledgeBase(db, orgId);
  return refreshed.error === "kbTooLong" ? { ok: true, id, warning: "kbTooLong" } : { ok: true, id };
}
