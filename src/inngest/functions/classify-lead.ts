import { inngest } from "@/infrastructure/events/inngest-client";
import { getAdminClient } from "@/infrastructure/repositories/supabase-clients";
import { classifyConversationLead } from "@/application/services/lead-classifier";
import { logger } from "@/lib/logger";

export const LEAD_CLASSIFY_EVENT = "lead.classify.requested";

/**
 * Classifies the lead once the conversation has been quiet for 30 minutes.
 * Debounce: every new message pushes the run back, so a busy conversation is classified once.
 */
export const classifyLead = inngest.createFunction(
  {
    id: "classify-lead",
    retries: 1,
    debounce: { key: "event.data.conversationId", period: "30m", timeout: "6h" },
    triggers: [{ event: LEAD_CLASSIFY_EVENT }],
  },
  async ({ event }) => {
    const { orgId, conversationId } = event.data as { orgId: string; conversationId: string };
    const result = await classifyConversationLead(getAdminClient(), { orgId, conversationId });
    return { result };
  },
);

/** Fire-and-forget: lead tracking must never fail message processing. */
export async function requestLeadClassification(orgId: string, conversationId: string): Promise<void> {
  try {
    await inngest.send({ name: LEAD_CLASSIFY_EVENT, data: { orgId, conversationId } });
  } catch (err) {
    logger.warn("Could not request lead classification", {
      orgId,
      conversationId,
      error: err instanceof Error ? err.message : String(err),
    });
  }
}
