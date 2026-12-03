import { inngest } from "@/infrastructure/events/inngest-client";
import { ingestKbDocument } from "@/application/services/ingest-kb-document";
import { createEmbeddingAdapter } from "@/infrastructure/adapters/embeddings/gateway-embedding-adapter";
import { getAdminClient } from "@/infrastructure/repositories/supabase-clients";
import { logger } from "@/lib/logger";
import { captureServerException } from "@/lib/posthog-server";
import { flushPostHogTelemetry } from "@/lib/posthog-telemetry";

export const ingestKbDocumentJob = inngest.createFunction(
  {
    id: "ingest-kb-document",
    concurrency: [{ key: "event.data.orgId", limit: 1 }],
    retries: 5,
    timeouts: { finish: "10m" },
    triggers: [{ event: "kb.document.uploaded" }],
    onFailure: async ({ event, error }) => {
      const original = event.data.event?.data as { documentId?: string; orgId?: string } | undefined;
      const documentId = original?.documentId;
      const orgId = original?.orgId;
      if (!documentId) return;

      const db = getAdminClient();
      const message =
        error instanceof Error ? error.message : "Falha ao processar documento após várias tentativas.";

      captureServerException(error, { orgId, documentId });

      await db
        .from("kb_documents")
        .update({
          status: "failed",
          error_message: message,
          updated_at: new Date().toISOString(),
        })
        .eq("id", documentId);

      await flushPostHogTelemetry();
    },
  },
  async ({ event }) => {
    const { orgId, documentId } = event.data as {
      orgId: string;
      documentId: string;
    };

    const embeddingProvider = createEmbeddingAdapter();
    if (!embeddingProvider) {
      throw new Error("Embeddings not configured (AI Gateway: set AI_GATEWAY_API_KEY outside Vercel)");
    }

    const db = getAdminClient();
    logger.info("Starting KB document ingest", { orgId, documentId });

    try {
      await ingestKbDocument(db, embeddingProvider, { orgId, documentId });
    } finally {
      await flushPostHogTelemetry();
    }
  },
);
