import { RetryableError, getStepMetadata } from "workflow";
import { runProcessIncomingMessageJobSafe } from "@/application/services/process-message-job";
import { tryLockAgentRun, unlockAgentRun } from "@/application/services/agent-run-lock";
import { getAdminClient } from "@/infrastructure/repositories/supabase-clients";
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

  await lockConversationStep(input.conversationId);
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

/** Waits (up to ~5 min) while another run answers the same conversation. */
async function lockConversationStep(conversationId: string) {
  "use step";
  if (!(await tryLockAgentRun(getAdminClient(), conversationId))) {
    throw new RetryableError("conversation busy", { retryAfter: 5_000 });
  }
}
lockConversationStep.maxRetries = 60;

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

async function recordFailureStep(input: ProcessMessageInput, message: string) {
  "use step";
  captureServerException(new Error(message), { ...input });
  await getAdminClient().from("webhook_failures").insert({ payload: input, error: message });
  await flushPostHogTelemetry();
}

async function afterReplyStep(orgId: string, conversationId: string) {
  "use step";
  await requestLeadClassification(orgId, conversationId);
  await scheduleSilenceFollowup(orgId, conversationId);
}
