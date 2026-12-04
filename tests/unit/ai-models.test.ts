import { describe, expect, it } from "vitest";
import {
  filterLiveModels,
  isAuthErrorMessage,
  keyHint,
  looksLikeKey,
  mergeModelOptions,
  providerOfModel,
  recommendedModel,
} from "@/lib/ai-models";
import { effectiveModelId } from "@/infrastructure/adapters/ai/language-model";
import { DEFAULT_AGENT_MODEL } from "@/lib/agent-models";

describe("ai-models", () => {
  it("detects the provider of a model id", () => {
    expect(providerOfModel("claude-sonnet-5-5")).toBe("anthropic");
    expect(providerOfModel("gpt-5-mini")).toBe("openai");
    expect(providerOfModel("o4-mini")).toBe("openai");
    expect(providerOfModel("llama-3")).toBeNull();
  });

  it("keeps only OpenAI chat models, newest first, without dated snapshots", () => {
    const out = filterLiveModels("openai", [
      { id: "gpt-4.1", created: 1 },
      { id: "gpt-5", created: 3 },
      { id: "gpt-5-2025-08-07", created: 4 },
      { id: "gpt-4o-realtime-preview", created: 5 },
      { id: "text-embedding-3-small", created: 6 },
      { id: "whisper-1", created: 7 },
      { id: "gpt-image-1", created: 8 },
    ]);
    expect(out.map((m) => m.id)).toEqual(["gpt-5", "gpt-4.1"]);
  });

  it("merges curated and live lists, curated first and filtered to what the key can use", () => {
    const options = mergeModelOptions("openai", [
      { id: "gpt-5-mini" },
      { id: "gpt-6", name: "GPT-6" },
    ]);
    expect(options.map((o) => o.id)).toEqual(["gpt-5-mini", "gpt-6"]);
    expect(options[1]).toMatchObject({ live: true, label: "GPT-6 (gpt-6)" });
    expect(options.some((o) => o.recommended)).toBe(true);
  });

  it("falls back to the curated list when the live list is unknown", () => {
    expect(mergeModelOptions("anthropic", null)[0].id).toBe(recommendedModel("anthropic"));
  });

  it("checks key shape and hides all but the last 4 characters", () => {
    expect(looksLikeKey("anthropic", "sk-ant-api03-" + "x".repeat(40))).toBe(true);
    expect(looksLikeKey("anthropic", "sk-proj-" + "x".repeat(40))).toBe(false);
    expect(looksLikeKey("openai", "sk-proj-" + "x".repeat(40))).toBe(true);
    expect(looksLikeKey("openai", "sk- has spaces " + "x".repeat(20))).toBe(false);
    expect(keyHint("sk-proj-abcdefghijWXYZ")).toBe("…WXYZ");
  });

  it("recognizes provider auth errors", () => {
    expect(isAuthErrorMessage("invalid x-api-key")).toBe(true);
    expect(isAuthErrorMessage("Incorrect API key provided: sk-...")).toBe(true);
    expect(isAuthErrorMessage("Overloaded")).toBe(false);
  });
});

describe("effectiveModelId", () => {
  it("never sends a model to the wrong provider", () => {
    expect(effectiveModelId("gpt-5", null)).toBe(DEFAULT_AGENT_MODEL);
    expect(effectiveModelId("claude-sonnet-5-5", { provider: "openai", apiKey: "k" })).toBe(recommendedModel("openai"));
    expect(effectiveModelId("gpt-5-mini", { provider: "openai", apiKey: "k" })).toBe("gpt-5-mini");
  });

  it("keeps mapping retired Anthropic ids", () => {
    expect(effectiveModelId("claude-3-haiku-20240307", null)).toBe("claude-haiku-5-5");
    expect(effectiveModelId("claude-3-haiku-20240307", { provider: "anthropic", apiKey: "k" })).toBe("claude-haiku-4-5-20251001");
  });
});
