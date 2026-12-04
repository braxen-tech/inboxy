import { describe, it, expect } from "vitest";
import { cacheTokens } from "@/infrastructure/adapters/claude/adapter";
import { effectiveModelId, toGatewayModelId } from "@/infrastructure/adapters/ai/language-model";

describe("cacheTokens", () => {
  it("reads AI SDK 6 usage details (what the gateway and @ai-sdk/anthropic v3 report)", () => {
    expect(
      cacheTokens({ inputTokenDetails: { cacheReadTokens: 6400, cacheWriteTokens: 54 } }, { anthropic: { cacheCreationInputTokens: 54 } }),
    ).toEqual({ read: 6400, write: 54 });
  });

  it("falls back to provider metadata and to zero", () => {
    expect(cacheTokens({}, { anthropic: { cacheReadInputTokens: 10, cacheCreationInputTokens: 5 } })).toEqual({ read: 10, write: 5 });
    expect(cacheTokens({}, undefined)).toEqual({ read: 0, write: 0 });
  });
});

describe("Sonnet 5.5 on the gateway", () => {
  it("maps the API id to the gateway id", () => {
    expect(toGatewayModelId("claude-sonnet-5-5")).toBe("anthropic/claude-sonnet-5.5");
    expect(toGatewayModelId("claude-haiku-5-5")).toBe("anthropic/claude-haiku-5.5");
  });

  it("platform companies on Sonnet 4.6 run on Sonnet 5.5; own Anthropic keys keep 4.6", () => {
    expect(effectiveModelId("claude-sonnet-4-6", null)).toBe("claude-sonnet-5-5");
    expect(effectiveModelId("claude-sonnet-4-6", { provider: "anthropic", apiKey: "k" })).toBe("claude-sonnet-4-6");
  });
});
