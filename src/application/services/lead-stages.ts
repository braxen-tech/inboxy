import type { SupabaseClient } from "@supabase/supabase-js";
import { defaultStages, MAX_STAGES, movePatch, type LeadStage } from "@/lib/lead-stages";
import { isLeadStatus } from "@/lib/leads";

function toStage(r: Record<string, unknown>): LeadStage {
  return {
    id: r.id as string,
    name: r.name as string,
    position: (r.position as number) ?? 0,
    systemStatus: isLeadStatus(r.system_status) ? r.system_status : null,
  };
}

/** The company's funnel columns, in order. Creates the default ones the first time. */
export async function listLeadStages(db: SupabaseClient, orgId: string): Promise<LeadStage[]> {
  const read = () =>
    db.from("lead_stages").select("id, name, position, system_status").eq("organization_id", orgId).order("position").order("created_at");
  const { data } = await read();
  if (data && data.length > 0) return data.map((r) => toStage(r as Record<string, unknown>));
  await db
    .from("lead_stages")
    .upsert(
      defaultStages().map((s) => ({ organization_id: orgId, name: s.name, position: s.position, system_status: s.systemStatus })),
      { onConflict: "organization_id,system_status", ignoreDuplicates: true },
    );
  const { data: seeded } = await read();
  return (seeded ?? []).map((r) => toStage(r as Record<string, unknown>));
}

export interface StageInput {
  /** Existing stage id; omitted for a new company stage. */
  id?: string;
  name: string;
}

/**
 * Saves names and order. Automatic stages can be renamed and moved but not removed; company stages missing from
 * the list are deleted (their leads go back to the automatic stage of their status).
 */
export async function saveLeadStages(
  db: SupabaseClient,
  orgId: string,
  input: StageInput[],
): Promise<{ ok: true } | { ok: false; error: string }> {
  if (input.length > MAX_STAGES) return { ok: false, error: `No máximo ${MAX_STAGES} etapas.` };
  const current = await listLeadStages(db, orgId);
  const byId = new Map(current.map((s) => [s.id, s]));
  for (const s of input) if (s.id && !byId.has(s.id)) return { ok: false, error: "Etapa inválida." };
  const kept = new Set(input.map((s) => s.id).filter(Boolean));
  const removedSystem = current.filter((s) => s.systemStatus && !kept.has(s.id));
  if (removedSystem.length) return { ok: false, error: "As etapas automáticas não podem ser removidas, só renomeadas." };

  const removed = current.filter((s) => !s.systemStatus && !kept.has(s.id)).map((s) => s.id);
  if (removed.length) await db.from("lead_stages").delete().eq("organization_id", orgId).in("id", removed);

  for (const [position, s] of input.entries()) {
    const name = s.name.trim().slice(0, 40);
    if (!name) return { ok: false, error: "Toda etapa precisa de um nome." };
    if (s.id) await db.from("lead_stages").update({ name, position }).eq("id", s.id).eq("organization_id", orgId);
    else await db.from("lead_stages").insert({ organization_id: orgId, name, position });
  }
  return { ok: true };
}

/** The team drags a lead to another column. */
export async function moveLeadToStage(
  db: SupabaseClient,
  orgId: string,
  contactId: string,
  stageId: string,
): Promise<{ ok: true } | { ok: false; error: string }> {
  const { data: stage } = await db
    .from("lead_stages")
    .select("id, name, position, system_status")
    .eq("id", stageId)
    .eq("organization_id", orgId)
    .maybeSingle();
  if (!stage) return { ok: false, error: "Etapa não encontrada." };
  const { error } = await db
    .from("contacts")
    .update({ ...movePatch(toStage(stage as Record<string, unknown>)), updated_at: new Date().toISOString() })
    .eq("id", contactId)
    .eq("organization_id", orgId);
  return error ? { ok: false, error: "Não foi possível mover o lead." } : { ok: true };
}
