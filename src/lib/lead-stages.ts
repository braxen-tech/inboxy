import { LEAD_STATUS_LABEL, LEAD_STATUSES, isLeadStatus, type LeadStatus } from "@/lib/leads";

/** A funnel column. `systemStatus` = automatic stage that follows the lead status (AI, payments, bookings). */
export interface LeadStage {
  id: string;
  name: string;
  position: number;
  systemStatus: LeadStatus | null;
}

export const MAX_STAGES = 12;

/** Default columns for a company that never customized its funnel. */
export function defaultStages(): Omit<LeadStage, "id">[] {
  return LEAD_STATUSES.map((s, i) => ({ name: LEAD_STATUS_LABEL[s], position: i, systemStatus: s }));
}

/** Column a lead shows in: its own stage when it has one, else the automatic stage of its status. */
export function stageOfLead(lead: { stageId: string | null; status: string }, stages: LeadStage[]): LeadStage | null {
  if (lead.stageId) {
    const own = stages.find((s) => s.id === lead.stageId);
    if (own) return own;
  }
  const status = isLeadStatus(lead.status) ? lead.status : "novo";
  return stages.find((s) => s.systemStatus === status) ?? null;
}

/**
 * What a move by the team writes on the contact.
 * - to an automatic stage: that status, and the lead follows the automatic flow again;
 * - to a company stage: only stage_id (the status stays, so reports and the AI keep working).
 */
export function movePatch(target: LeadStage): { lead_status?: LeadStatus; stage_id: string | null } {
  return target.systemStatus ? { lead_status: target.systemStatus, stage_id: null } : { stage_id: target.id };
}

/**
 * Whether an automatic status change takes the lead out of a company stage.
 * Payments and bookings are facts and always do; the AI's own classification never does.
 */
export function automaticMoveLeavesCustomStage(source: "payment" | "booking" | "ai"): boolean {
  return source !== "ai";
}
