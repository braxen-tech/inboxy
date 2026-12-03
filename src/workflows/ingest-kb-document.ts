import { ingestKbDocument } from "@/application/services/ingest-kb-document";
import { createEmbeddingAdapter } from "@/infrastructure/adapters/embeddings/gateway-embedding-adapter";
import { getAdminClient } from "@/infrastructure/repositories/supabase-clients";
import { logger } from "@/lib/logger";
import { captureServerException } from "@/lib/posthog-server";
import { flushPostHogTelemetry } from "@/lib/posthog-telemetry";

/** Uploaded KB document → chunks + embeddings. Up to 6 attempts (rate limits back off). */
export async function ingestKbDocumentWorkflow(orgId: string, documentId: string) {
  "use workflow";
  try {
    await ingestStep(orgId, documentId);
  } catch (error) {
    await markFailedStep(orgId, documentId, error instanceof Error ? error.message : String(error));
  }
}

async function ingestStep(orgId: string, documentId: string) {
  "use step";
  const embeddings = createEmbeddingAdapter();
  if (!embeddings) throw new Error("Embeddings not configured (AI Gateway: set AI_GATEWAY_API_KEY outside Vercel)");
  logger.info("Starting KB document ingest", { orgId, documentId });
  try {
    await ingestKbDocument(getAdminClient(), embeddings, { orgId, documentId });
  } finally {
    await flushPostHogTelemetry();
  }
}
ingestStep.maxRetries = 5;

async function markFailedStep(orgId: string, documentId: string, message: string) {
  "use step";
  captureServerException(new Error(message), { orgId, documentId });
  await getAdminClient()
    .from("kb_documents")
    .update({ status: "failed", error_message: message || "Falha ao processar documento após várias tentativas.", updated_at: new Date().toISOString() })
    .eq("id", documentId);
  await flushPostHogTelemetry();
}
