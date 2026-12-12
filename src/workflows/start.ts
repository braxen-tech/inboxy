import { resumeHook, start } from "workflow/api";
import { logger } from "@/lib/logger";
import { classifyLeadWorkflow, leadHookToken } from "./classify-lead";
import {
  manualFollowupHookToken,
  manualFollowupWorkflow,
  silenceFollowupWorkflow,
  silenceHookToken,
} from "./followups";
import { trialEmailsWorkflow } from "./trial-emails";
import { broadcastHookToken, broadcastWorkflow } from "./broadcast";
import { liveNoticeWorkflow } from "./live-notice";
import type { LiveNoticeRequest } from "@/application/services/live-notice";
import { notificationWorkflow } from "./notifications";
import type { NotificationEvent } from "@/lib/notifications";

/** Fire-and-forget: lead tracking must never fail message processing. */
export async function requestLeadClassification(orgId: string, conversationId: string): Promise<void> {
  try {
    // A run already waiting on this conversation: restart its quiet timer.
    await resumeHook(leadHookToken(conversationId), { at: Date.now() });
    return;
  } catch {
    // no run waiting yet
  }
  try {
    await start(classifyLeadWorkflow, [orgId, conversationId]);
  } catch (err) {
    logger.warn("Could not request lead classification", {
      orgId,
      conversationId,
      error: err instanceof Error ? err.message : String(err),
    });
  }
}

/** Starts a workflow, or wakes the one already waiting on `token` so it re-checks its rules. */
async function startOrWake(token: string, begin: () => Promise<unknown>, ctx: Record<string, unknown>): Promise<void> {
  try {
    await resumeHook(token, { at: Date.now() });
    return;
  } catch {
    // nothing waiting yet
  }
  try {
    await begin();
  } catch (err) {
    logger.warn("Could not start follow-up workflow", { ...ctx, error: err instanceof Error ? err.message : String(err) });
  }
}

/** After every AI reply: (re)start the conversation's silence timer for the automatic nudge. */
export async function scheduleSilenceFollowup(orgId: string, conversationId: string): Promise<void> {
  await startOrWake(silenceHookToken(conversationId), () => start(silenceFollowupWorkflow, [orgId, conversationId]), {
    orgId,
    conversationId,
  });
}

/** When the AI schedules (or moves) a follow-up. */
export async function scheduleManualFollowup(followupId: string): Promise<void> {
  await startOrWake(manualFollowupHookToken(followupId), () => start(manualFollowupWorkflow, [followupId]), { followupId });
}

/** When a company's trial starts (Stripe webhook): welcome now, then the day-3 and day-7 e-mails. */
export async function scheduleTrialEmails(orgId: string, trialStartedAtMs: number): Promise<void> {
  try {
    await start(trialEmailsWorkflow, [orgId, trialStartedAtMs]);
  } catch (err) {
    logger.warn("Could not start trial e-mails", { orgId, error: err instanceof Error ? err.message : String(err) });
  }
}

/** A live lesson was scheduled: e-mail the course's students in the background. Never throws (the schedule already saved). */
export async function startLiveNotice(req: LiveNoticeRequest): Promise<void> {
  try {
    await start(liveNoticeWorkflow, [req]);
  } catch (err) {
    logger.warn("Could not start live notice", { lessonId: req.lessonId, error: err instanceof Error ? err.message : String(err) });
  }
}

/** "Enviar" or "Agendar" on a new campaign. Throws if the run could not start (the action marks it failed). */
export async function startBroadcast(broadcastId: string, orgId: string): Promise<void> {
  await start(broadcastWorkflow, [broadcastId, orgId]);
}

/** A scheduled campaign was moved or canceled: wake its run so it reads the campaign again. */
export async function wakeBroadcast(broadcastId: string, orgId: string): Promise<void> {
  await startOrWake(broadcastHookToken(broadcastId), () => start(broadcastWorkflow, [broadcastId, orgId]), { broadcastId });
}

/**
 * Something important happened (sale, refund, disconnected channel...): notify the company's admins in the bell and by
 * e-mail, out of the request. Never throws. If the workflow cannot start, delivers right here (still idempotent).
 */
export async function emitNotification(event: NotificationEvent): Promise<void> {
  try {
    await start(notificationWorkflow, [event]);
    return;
  } catch (err) {
    logger.warn("Could not start notification workflow, delivering inline", {
      orgId: event.orgId,
      type: event.type,
      error: err instanceof Error ? err.message : String(err),
    });
  }
  try {
    const [{ deliverNotification }, { getAdminClient }] = await Promise.all([
      import("@/application/services/notifications"),
      import("@/infrastructure/repositories/supabase-clients"),
    ]);
    await deliverNotification(getAdminClient(), event);
  } catch (err) {
    logger.error("Notification delivery failed", {
      orgId: event.orgId,
      type: event.type,
      error: err instanceof Error ? err.message : String(err),
    });
  }
}
