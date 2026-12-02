import type { SupabaseClient } from "@supabase/supabase-js";
import { logger } from "@/lib/logger";
import { captureServerEvent } from "@/lib/posthog-server";
import { cancelPendingFollowups } from "@/application/services/cancel-pending-followups";

export interface HandoffToHumanParams {
  db: SupabaseClient;
  orgId: string;
  conversationId: string;
  /** Member (auth user id) to assign; omitted = unassigned human queue. */
  assigneeUserId?: string | null;
  assigneeName?: string;
  logContext?: Record<string, string>;
}

/**
 * Moves the conversation to the human queue in the Inbox:
 * status "open" (the AI stops answering) and, optionally, assigned to a member.
 */
export async function handoffConversationToHuman(
  params: HandoffToHumanParams,
): Promise<{ ok: true } | { ok: false; error: string }> {
  const { db, orgId, conversationId, assigneeUserId, assigneeName, logContext = {} } = params;

  const { error: dbError } = await db
    .from("conversations")
    .update({
      status: "open",
      ...(assigneeUserId !== undefined ? { assigned_to: assigneeUserId } : {}),
      updated_at: new Date().toISOString(),
    })
    .eq("id", conversationId)
    .eq("organization_id", orgId);

  if (dbError) {
    logger.error("Handoff: failed to update conversation status", { ...logContext, error: dbError.message });
    return { ok: false, error: dbError.message };
  }

  await cancelPendingFollowups(db, conversationId, "human_handoff");

  logger.info("Conversation handed off to human", { ...logContext, assigneeName: assigneeName ?? "" });
  captureServerEvent("human_handoff", {
    orgId,
    conversationId,
    trigger: logContext.trigger,
    assignee_id: assigneeUserId ?? undefined,
    assignee_name: assigneeName,
  });
  return { ok: true };
}
