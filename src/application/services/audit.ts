import type { SupabaseClient } from "@supabase/supabase-js";
import { logger } from "@/lib/logger";

/**
 * Who did what to whom, in public.audit_log (server-only table: RLS on, no policies).
 * Actions on people carry `target_user_id` / `target_email` in `details`, so the /admin user page can show a
 * person's history across companies (indexed in 00084).
 */
export type AuditAction =
  | "member.invited"
  | "member.invite_resent"
  | "member.invite_revoked"
  | "member.joined"
  | "member.role_changed"
  | "member.removed"
  | "platform.user_suspended"
  | "platform.user_reactivated"
  | "platform.invite_resent";

export interface AuditEntry {
  orgId: string | null;
  actorId: string;
  action: AuditAction;
  targetUserId?: string | null;
  targetEmail?: string | null;
  details?: Record<string, unknown>;
}

/** Builds the row; exported for tests. */
export function auditRow(e: AuditEntry) {
  return {
    organization_id: e.orgId,
    user_id: e.actorId,
    action: e.action,
    details: {
      ...(e.details ?? {}),
      ...(e.targetUserId ? { target_user_id: e.targetUserId } : {}),
      ...(e.targetEmail ? { target_email: e.targetEmail.trim().toLowerCase() } : {}),
    },
  };
}

/** Never blocks the action it records: a failed write is logged as an error for the runbook alert. */
export async function recordAudit(db: SupabaseClient, e: AuditEntry): Promise<void> {
  const { error } = await db.from("audit_log").insert(auditRow(e));
  if (error) logger.error("audit_log insert failed", { action: e.action, orgId: e.orgId ?? undefined, error: error.message });
}
