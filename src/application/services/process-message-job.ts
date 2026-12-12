import {
  processIncomingMessage,
  RetryableProcessingError,
} from "@/application/use-cases/process-incoming-message";
import { createMessagingChannel } from "@/infrastructure/adapters/messaging-channel-factory";
import { ClaudeAdapter } from "@/infrastructure/adapters/claude/adapter";
import { GoogleCalendarAdapter } from "@/infrastructure/adapters/google-calendar/adapter";
import { StripeCatalogAdapter } from "@/infrastructure/adapters/stripe/catalog-adapter";
import { UnifiedCatalogAdapter } from "@/infrastructure/adapters/catalog/unified-catalog-adapter";
import { StripePaymentAdapter } from "@/infrastructure/adapters/stripe";
import { createEmbeddingAdapter } from "@/infrastructure/adapters/embeddings/gateway-embedding-adapter";
import { PgVectorKnowledgeRetriever } from "@/infrastructure/adapters/pgvector/knowledge-retriever";
import { createToolRegistry } from "@/infrastructure/tools/bootstrap";
import { AesSecretStore } from "@/infrastructure/crypto/aes-secret-store";
import { getAdminClient } from "@/infrastructure/repositories/supabase-clients";
import { logger } from "@/lib/logger";
import {
  captureServerEvent,
  captureServerException,
} from "@/lib/posthog-server";
import { flushPostHogTelemetry } from "@/lib/posthog-telemetry";

export interface ProcessMessageJobInput {
  orgId: string;
  conversationId: string;
  messageId: string;
  correlationId: string;
  isFinalAttempt?: boolean;
}

/** Runs the AI reply pipeline (process-message workflow). */
export async function runProcessIncomingMessageJob(
  input: ProcessMessageJobInput,
): Promise<void> {
  const encryptionKey = process.env.ENCRYPTION_KEY?.trim();
  if (!encryptionKey) {
    throw new Error("ENCRYPTION_KEY is not set");
  }

  const db = getAdminClient();
  const agentRunner = new ClaudeAdapter();
  const embeddings = createEmbeddingAdapter();
  const knowledgeRetriever = embeddings ? new PgVectorKnowledgeRetriever(db, embeddings) : undefined;
  const secretStore = new AesSecretStore(encryptionKey);
  const toolRegistry = createToolRegistry({
    calendarProvider: new GoogleCalendarAdapter(),
    productCatalog: new UnifiedCatalogAdapter(db, new StripeCatalogAdapter(db)),
    paymentGateway: new StripePaymentAdapter(),
    knowledgeRetriever,
    db,
    secretStore,
  });

  await processIncomingMessage(
    { db, agentRunner, resolveChannel: createMessagingChannel, toolRegistry, secretStore },
    input,
  );
}

export async function runProcessIncomingMessageJobSafe(
  input: ProcessMessageJobInput,
): Promise<void> {
  try {
    await runProcessIncomingMessageJob(input);
  } catch (error) {
    if (error instanceof RetryableProcessingError) {
      logger.warn("process-incoming-message will retry", { reason: error.message, ...input });
      throw error;
    }
    logger.error("process-incoming-message job failed", {
      error: String(error),
      ...input,
    });
    captureServerEvent("message_processing_failed", {
      ...input,
      error_message: error instanceof Error ? error.message : String(error),
    });
    captureServerException(error, { ...input });
    throw error;
  } finally {
    await flushPostHogTelemetry();
  }
}
