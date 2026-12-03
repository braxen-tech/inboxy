import { createHook, sleep } from "workflow";
import { classifyConversationLead } from "@/application/services/lead-classifier";
import { getAdminClient } from "@/infrastructure/repositories/supabase-clients";

export const LEAD_QUIET_PERIOD_MS = 30 * 60 * 1000;
export const LEAD_MAX_WAIT_MS = 6 * 60 * 60 * 1000;

export function leadHookToken(conversationId: string): string {
  return `lead-classify:${conversationId}`;
}

/**
 * Debounce: classifies the lead once the conversation has been quiet for 30 minutes (at most 6h
 * after the first message). Each new message resumes the hook, which restarts the quiet timer.
 */
export async function classifyLeadWorkflow(orgId: string, conversationId: string) {
  "use workflow";

  const hook = createHook<{ at: number }>({ token: leadHookToken(conversationId) });
  if (await hook.getConflict()) return { skipped: "already-waiting" };

  const deadline = Date.now() + LEAD_MAX_WAIT_MS;
  const messages = hook[Symbol.asyncIterator]();
  let next = messages.next();
  for (;;) {
    const wait = Math.min(LEAD_QUIET_PERIOD_MS, deadline - Date.now());
    if (wait <= 0) break;
    const woke = await Promise.race([next.then(() => "message" as const), sleep(wait).then(() => "quiet" as const)]);
    if (woke === "quiet") break;
    next = messages.next();
  }

  return { result: await classifyStep(orgId, conversationId) };
}

async function classifyStep(orgId: string, conversationId: string) {
  "use step";
  return classifyConversationLead(getAdminClient(), { orgId, conversationId });
}
classifyStep.maxRetries = 1;
