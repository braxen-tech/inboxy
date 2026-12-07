import type { SupabaseClient } from "@supabase/supabase-js";
import { defaultStages, MAX_STAGES, movePatch, type LeadStage } from "@/lib/lead-stages";
import { isLeadStatus } from "@/lib/leads";
import { logger } from "@/lib/logger";

function toStage(r: Record<string, unknown>): LeadStage {
  return {
    id: r.id as string,
    name: r.name as string,
    position: (r.position as number) ?? 0,
    systemStatus: isLeadStatus(r.system_status) ? r.system_status : null,
  };
}

/**
 * The company's funnel columns, in order. Makes sure the five automatic stages exist (creates the missing ones),
 * so the board never comes up without columns.
 */
export async function listLeadStages(db: SupabaseClient, orgId: string): Promise<LeadStage[]> {
  // Next.js memoizes identical GET fetches within one render, so re-running the same query after
  // seeding would return the first (empty) answer. The re-read asks for one extra column: a new URL.
  const read = () =>
    db.from("lead_stages").select("id, name, position, system_status").eq("organization_id", orgId).order("position").order("created_at");
  const reread = () =>
    db
      .from("lead_stages")
      .select("id, name, position, system_status, created_at")
      .eq("organization_id", orgId)
      .order("position")
      .order("created_at");
  const first = await read();
  if (first.error) logger.error("listLeadStages read failed", { orgId, error: first.error.message });
  const stages = (first.data ?? []).map((r) => toStage(r as Record<string, unknown>));
  const missing = defaultStages().filter((d) => !stages.some((s) => s.systemStatus === d.systemStatus));
  if (missing.length === 0) return stages;

  const offset = stages.length;
  const { error } = await db.from("lead_stages").upsert(
    missing.map((s, i) => ({ organization_id: orgId, name: s.name, position: offset + i, system_status: s.systemStatus })),
    { onConflict: "organization_id,system_status", ignoreDuplicates: true },
  );
  if (error) logger.error("listLeadStages seed failed", { orgId, error: error.message });
  const again = await reread();
  if (again.error) logger.error("listLeadStages reread failed", { orgId, error: again.error.message });
  return (again.data ?? []).map((r) => toStage(r as Record<string, unknown>));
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
  const names = input.map((s) => s.name.trim().toLowerCase());
  if (new Set(names).size !== names.length) return { ok: false, error: "Há duas etapas com o mesmo nome. Use nomes diferentes." };
  const kept = new Set(input.map((s) => s.id).filter(Boolean));
  // Automatic stages can't be removed: any left out of the list are kept, at the end.
  const keptSystem = current.filter((s) => s.systemStatus && !kept.has(s.id)).map((s) => ({ id: s.id, name: s.name }));
  if (input.length + keptSystem.length > MAX_STAGES) return { ok: false, error: `No máximo ${MAX_STAGES} etapas.` };
  input = [...input, ...keptSystem];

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
