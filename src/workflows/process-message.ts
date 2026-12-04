import { RetryableError, getStepMetadata } from "workflow";
import { runProcessIncomingMessageJobSafe } from "@/application/services/process-message-job";
import { tryLockAgentRun, unlockAgentRun } from "@/application/services/agent-run-lock";
import { escalateUnprocessedMessage } from "@/application/services/unprocessed-message";
import { getAdminClient } from "@/infrastructure/repositories/supabase-clients";
import { logger } from "@/lib/logger";
import { captureServerException } from "@/lib/posthog-server";
import { flushPostHogTelemetry } from "@/lib/posthog-telemetry";
import { requestLeadClassification, scheduleSilenceFollowup } from "./start";

export interface ProcessMessageInput {
  orgId: string;
  conversationId: string;
  messageId: string;
  correlationId: string;
}

/** Inbound message → AI reply. One run at a time per conversation (DB lock), 3 attempts. */
export async function processMessageWorkflow(input: ProcessMessageInput) {
  "use workflow";

  try {
    await lockConversationStep(input.conversationId);
  } catch (error) {
    await recordFailureStep(input, `lock: ${error instanceof Error ? error.message : String(error)}`);
    return { ok: false };
  }
  try {
    await runAgentStep(input);
  } catch (error) {
    await recordFailureStep(input, error instanceof Error ? error.message : String(error));
    return { ok: false };
  } finally {
    await unlockConversationStep(input.conversationId);
  }
  await afterReplyStep(input.orgId, input.conversationId);
  return { ok: true };
}

/** Waits while another run answers the same conversation: longer than the lock's own expiry (330 s). */
async function lockConversationStep(conversationId: string) {
  "use step";
  if (!(await tryLockAgentRun(getAdminClient(), conversationId))) {
    throw new RetryableError("conversation busy", { retryAfter: 5_000 });
  }
}
lockConversationStep.maxRetries = 80;

async function runAgentStep(input: ProcessMessageInput) {
  "use step";
  const { attempt, maxAttempts } = getStepMetadata();
  await runProcessIncomingMessageJobSafe({ ...input, isFinalAttempt: attempt >= maxAttempts });
}
runAgentStep.maxRetries = 2;

async function unlockConversationStep(conversationId: string) {
  "use step";
  await unlockAgentRun(getAdminClient(), conversationId);
}

/** Every retry failed: make it visible (PostHog, /admin) and hand the conversation to a person. */
async function recordFailureStep(input: ProcessMessageInput, message: string) {
  "use step";
  const db = getAdminClient();
  logger.error("Message processing gave up", { ...input, error: message });
  captureServerException(new Error(message), { ...input });
  await db.from("webhook_failures").insert({ payload: { source: "process_message", ...input }, error: message });
  await escalateUnprocessedMessage(db, { ...input, error: message });
  await flushPostHogTelemetry();
}

async function afterReplyStep(orgId: string, conversationId: string) {
  "use step";
  await requestLeadClassification(orgId, conversationId);
  await scheduleSilenceFollowup(orgId, conversationId);
}
