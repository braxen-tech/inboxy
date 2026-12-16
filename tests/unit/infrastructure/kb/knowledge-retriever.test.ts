import { describe, it, expect } from "vitest";
import type { SupabaseClient } from "@supabase/supabase-js";
import { PgVectorKnowledgeRetriever, MIN_KB_MATCH_SCORE } from "@/infrastructure/adapters/pgvector/knowledge-retriever";
import { Ok } from "@/domain/errors";
import { toOrgId } from "@/domain/value-objects";
import type { EmbeddingProvider } from "@/domain/ports/embedding-provider";

const embedder: EmbeddingProvider = { embed: async (texts) => Ok(texts.map(() => new Array(1024).fill(0))) };

function dbReturning(rows: { content: string; score: number; document_title: string }[]) {
  return { rpc: async () => ({ data: rows, error: null }) } as unknown as SupabaseClient;
}

describe("PgVectorKnowledgeRetriever", () => {
  it("drops chunks below the minimum similarity so noise never reaches the prompt", async () => {
    const retriever = new PgVectorKnowledgeRetriever(
      dbReturning([
        { content: "preço do plano", score: 0.62, document_title: "a.pdf" },
        { content: "quase", score: MIN_KB_MATCH_SCORE, document_title: "a.pdf" },
        { content: "nada a ver", score: 0.08, document_title: "b.pdf" },
      ]),
      embedder,
    );
    const result = await retriever.retrieve(toOrgId("00000000-0000-4000-8000-000000000001"), "preço", 4);
    expect(result.ok && result.value.map((c) => c.content)).toEqual(["preço do plano", "quase"]);
  });
});
