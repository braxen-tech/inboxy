import { APICallError, RetryError, embedMany } from "ai";
import type { EmbeddingProvider, EmbeddingError } from "@/domain/ports/embedding-provider";
import type { Result } from "@/domain/errors";
import { Ok, Err } from "@/domain/errors";
import { logger } from "@/lib/logger";
import { buildEmbeddingBatches } from "./embedding-batches";

/** Embedding model served through the Vercel AI Gateway (billed on the Vercel invoice). */
export const EMBEDDING_MODEL = "openai/text-embedding-3-small";
/** Must match the `vector(1024)` columns in kb_chunks. */
export const EMBEDDING_DIMENSIONS = 1024;
const MAX_RETRIES = 4;

/** The gateway authenticates with the Vercel OIDC token on Vercel, or AI_GATEWAY_API_KEY elsewhere. */
export function isEmbeddingConfigured(): boolean {
  return Boolean(process.env.AI_GATEWAY_API_KEY?.trim() || process.env.VERCEL_OIDC_TOKEN?.trim() || process.env.VERCEL);
}

export function mapEmbeddingError(error: unknown): EmbeddingError {
  // After the SDK's own retries, the last HTTP error is wrapped in a RetryError.
  const err = RetryError.isInstance(error) ? error.lastError : error;
  const status = APICallError.isInstance(err) ? err.statusCode : undefined;
  if (status === 429) {
    return { code: "RATE_LIMITED", message: "Limite de requisições de embeddings atingido. Tente novamente em alguns minutos." };
  }
  const text = err instanceof Error ? err.message.toLowerCase() : String(err).toLowerCase();
  if (status === 413 || text.includes("too large") || text.includes("maximum context")) {
    return { code: "EMBEDDING_FAILED", message: "Documento grande demais para indexar de uma vez. Divida em arquivos menores." };
  }
  return { code: "EMBEDDING_FAILED", message: `Falha ao gerar embeddings${status ? ` (${status})` : ""}.` };
}

export class GatewayEmbeddingAdapter implements EmbeddingProvider {
  async embed(texts: string[], options?: { inputType?: "document" | "query" }): Promise<Result<number[][], EmbeddingError>> {
    if (texts.length === 0) return Ok([]);

    const batches = options?.inputType === "query" && texts.length === 1 ? [texts] : buildEmbeddingBatches(texts);
    const all: number[][] = [];

    for (const batch of batches) {
      try {
        const { embeddings } = await embedMany({
          model: EMBEDDING_MODEL,
          values: batch,
          maxRetries: MAX_RETRIES,
          providerOptions: { openai: { dimensions: EMBEDDING_DIMENSIONS } },
        });
        if (embeddings.length !== batch.length || embeddings.some((e) => e.length !== EMBEDDING_DIMENSIONS)) {
          logger.error("Embedding gateway returned unexpected shape", {
            expected: batch.length,
            got: embeddings.length,
            dims: embeddings[0]?.length,
          });
          return Err({ code: "EMBEDDING_FAILED", message: "Resposta inesperada do serviço de embeddings." });
        }
        all.push(...embeddings);
      } catch (err) {
        logger.error("Embedding gateway failed", { error: String(err), batchSize: batch.length });
        return Err(mapEmbeddingError(err));
      }
    }

    return Ok(all);
  }
}

export function createEmbeddingAdapter(): GatewayEmbeddingAdapter | null {
  return isEmbeddingConfigured() ? new GatewayEmbeddingAdapter() : null;
}
