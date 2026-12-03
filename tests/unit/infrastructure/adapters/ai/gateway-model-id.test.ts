import { describe, it, expect } from "vitest";
import { toGatewayModelId } from "@/infrastructure/adapters/ai/language-model";

describe("toGatewayModelId", () => {
  it("maps Anthropic API ids to AI Gateway ids", () => {
    expect(toGatewayModelId("claude-haiku-4-5-20251001")).toBe("anthropic/claude-haiku-4.5");
    expect(toGatewayModelId("claude-sonnet-4-6")).toBe("anthropic/claude-sonnet-4.6");
    expect(toGatewayModelId("claude-opus-4-8")).toBe("anthropic/claude-opus-4.8");
    expect(toGatewayModelId("claude-sonnet-5")).toBe("anthropic/claude-sonnet-5");
    expect(toGatewayModelId("claude-opus-5-5")).toBe("anthropic/claude-opus-5.5");
  });
});
