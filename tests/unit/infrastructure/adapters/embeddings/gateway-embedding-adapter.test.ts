import { describe, it, expect, vi, beforeEach } from "vitest";
import { APICallError } from "ai";

const embedMany = vi.fn();
vi.mock("ai", async (orig) => ({ ...(await orig<typeof import("ai")>()), embedMany: (...a: unknown[]) => embedMany(...a) }));

import {
  EMBEDDING_DIMENSIONS,
  EMBEDDING_MODEL,
  GatewayEmbeddingAdapter,
  mapEmbeddingError,
} from "@/infrastructure/adapters/embeddings/gateway-embedding-adapter";

const vec = () => Array(EMBEDDING_DIMENSIONS).fill(0.1);

describe("GatewayEmbeddingAdapter", () => {
  beforeEach(() => embedMany.mockReset());

  it("asks the gateway for 1024-dim vectors and returns them in order", async () => {
    embedMany.mockResolvedValue({ embeddings: [vec(), vec()] });
    const res = await new GatewayEmbeddingAdapter().embed(["a", "b"]);
    expect(res.ok && res.value).toHaveLength(2);
    expect(embedMany).toHaveBeenCalledWith(
      expect.objectContaining({ model: EMBEDDING_MODEL, providerOptions: { openai: { dimensions: 1024 } } }),
    );
  });

  it("rejects vectors with the wrong size instead of storing them", async () => {
    embedMany.mockResolvedValue({ embeddings: [[0.1, 0.2]] });
    const res = await new GatewayEmbeddingAdapter().embed(["a"]);
    expect(res.ok).toBe(false);
  });

  it("maps 429 to RATE_LIMITED so ingestion retries", async () => {
    const err = new APICallError({ message: "slow down", url: "x", requestBodyValues: {}, statusCode: 429 });
    expect(mapEmbeddingError(err).code).toBe("RATE_LIMITED");
  });

  it("empty input makes no call", async () => {
    expect((await new GatewayEmbeddingAdapter().embed([])).ok).toBe(true);
    expect(embedMany).not.toHaveBeenCalled();
  });
});
