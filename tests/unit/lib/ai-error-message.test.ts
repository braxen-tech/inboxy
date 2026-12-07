import { describe, expect, it } from "vitest";
import { describeAiError } from "@/lib/ai-error-message";

describe("describeAiError", () => {
  it("explains a missing or rejected key", () => {
    expect(describeAiError("API_ERROR: Anthropic API key is missing. Pass it using the 'apiKey' parameter")).toContain(
      "chave de IA",
    );
    expect(describeAiError("401 invalid x-api-key")).toContain("chave de IA");
  });

  it("explains credits, rate limits, timeouts and outages", () => {
    expect(describeAiError("Your credit balance is too low")).toContain("créditos");
    expect(describeAiError("429 Too Many Requests")).toContain("Muitas mensagens");
    expect(describeAiError("TIMEOUT: Agent run timed out after 60s")).toContain("demorou demais");
    expect(describeAiError("529 Overloaded")).toContain("instável");
  });

  it("falls back to a generic message and never echoes the provider text", () => {
    const msg = describeAiError("something odd happened in the provider");
    expect(msg).toBe("A IA não conseguiu responder agora. Tente de novo em alguns minutos.");
    expect(describeAiError(null)).toBe(msg);
  });
});
