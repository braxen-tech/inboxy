import { inngest } from "@/infrastructure/events/inngest-client";
import { runProcessIncomingMessageJobSafe } from "@/application/services/process-message-job";
import { getAdminClient } from "@/infrastructure/repositories/supabase-clients";
import { captureServerException } from "@/lib/posthog-server";
import { flushPostHogTelemetry } from "@/lib/posthog-telemetry";
import { requestLeadClassification } from "./classify-lead";

const MAX_RETRIES = 2;

export const processMessage = inngest.createFunction(
  {
    id: "process-incoming-message",
    concurrency: [{ key: "event.data.conversationId", limit: 1 }],
    retries: MAX_RETRIES,
    timeouts: { finish: "5m" },
    triggers: [{ event: "message.received" }],
    onFailure: async ({ event, error }) => {
      const original = event.data.event?.data as
        | {
            orgId?: string;
            conversationId?: string;
            messageId?: string;
            correlationId?: string;
          }
        | undefined;

      if (!original?.messageId) return;

      const db = getAdminClient();
      const message =
        error instanceof Error
          ? error.message
          : "Falha ao processar mensagem após várias tentativas.";

      captureServerException(error, original);

      await db.from("webhook_failures").insert({
        payload: original,
        error: message,
      });

      await flushPostHogTelemetry();
    },
  },
  async ({ event, attempt }) => {
    const { orgId, conversationId, messageId, correlationId } = event.data as {
      orgId: string;
      conversationId: string;
      messageId: string;
      correlationId: string;
    };

    await runProcessIncomingMessageJobSafe({
      orgId,
      conversationId,
      messageId,
      correlationId,
      // attempt is 0-based; with retries: MAX_RETRIES the last run is attempt === MAX_RETRIES.
      isFinalAttempt: attempt >= MAX_RETRIES,
    });

    await requestLeadClassification(orgId, conversationId);
  },
);
