import type { SupabaseClient } from "@supabase/supabase-js";
import { logger } from "@/lib/logger";
import { captureServerEvent } from "@/lib/posthog-server";
import { cancelPendingFollowups } from "@/application/services/cancel-pending-followups";
import { isRoutingChange, notifyHandoff, readConversationRouting } from "@/application/services/handoff-notifications";

export interface HandoffToHumanParams {
  db: SupabaseClient;
  orgId: string;
  conversationId: string;
  /** Member (auth user id) to assign; omitted = unassigned human queue. */
  assigneeUserId?: string | null;
  assigneeName?: string;
  logContext?: Record<string, string>;
  /** E-mail the assignee (or the team, for the unassigned queue). Default true. */
  notify?: boolean;
}

/**
 * Moves the conversation to the human queue in the Inbox:
 * status "open" (the AI stops answering) and, optionally, assigned to a member.
 */
export async function handoffConversationToHuman(
  params: HandoffToHumanParams,
): Promise<{ ok: true } | { ok: false; error: string }> {
  const { db, orgId, conversationId, assigneeUserId, assigneeName, logContext = {}, notify = true } = params;
  const before = notify ? await readConversationRouting(db, orgId, conversationId) : null;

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

  const finalAssignee = assigneeUserId !== undefined ? (assigneeUserId ?? null) : (before?.assignedTo ?? null);
  if (notify && isRoutingChange(before, finalAssignee)) {
    await notifyHandoff(db, {
      orgId,
      conversationId,
      assigneeUserId: finalAssignee,
      trigger: logContext.trigger ?? "ai_tool",
      reason: logContext.reason,
    });
  }
  return { ok: true };
}
