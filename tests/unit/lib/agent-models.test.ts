import { describe, it, expect } from "vitest";
import { DEFAULT_AGENT_MODEL, resolveAgentModel, supportsEffort } from "@/lib/agent-models";

describe("resolveAgentModel", () => {
  it("returns default for empty values", () => {
    expect(resolveAgentModel(null)).toBe(DEFAULT_AGENT_MODEL);
    expect(resolveAgentModel(undefined)).toBe(DEFAULT_AGENT_MODEL);
    expect(resolveAgentModel("  ")).toBe(DEFAULT_AGENT_MODEL);
  });

  it("maps retired Sonnet 4 to Sonnet 4.6", () => {
    expect(resolveAgentModel("claude-sonnet-4-20250514")).toBe("claude-sonnet-4-6");
  });

  it("passes through current model ids", () => {
    expect(resolveAgentModel("claude-sonnet-4-6")).toBe("claude-sonnet-4-6");
    expect(resolveAgentModel("claude-haiku-4-5-20251001")).toBe("claude-haiku-4-5-20251001");
  });

  it("default is Sonnet 5.5", () => {
    expect(DEFAULT_AGENT_MODEL).toBe("claude-sonnet-5-5");
  });

  it("platform AI upgrades older Sonnet/Haiku to 5.5; own keys keep their pick", () => {
    expect(resolveAgentModel("claude-sonnet-4-6", { platform: true })).toBe("claude-sonnet-5-5");
    expect(resolveAgentModel("claude-haiku-4-5-20251001", { platform: true })).toBe("claude-haiku-5-5");
    expect(resolveAgentModel("claude-sonnet-4-20250514", { platform: true })).toBe("claude-sonnet-5-5");
    expect(resolveAgentModel("claude-opus-5-5", { platform: true })).toBe("claude-opus-5-5");
  });
});

describe("supportsEffort", () => {
  it("only on models that accept the effort setting", () => {
    expect(supportsEffort("claude-sonnet-5-5")).toBe(true);
    expect(supportsEffort("claude-opus-5-5")).toBe(true);
    expect(supportsEffort("claude-opus-4-8")).toBe(true);
    expect(supportsEffort("claude-haiku-4-5-20251001")).toBe(false);
    expect(supportsEffort("claude-sonnet-4-6")).toBe(false);
    expect(supportsEffort("gpt-5")).toBe(false);
  });
});
