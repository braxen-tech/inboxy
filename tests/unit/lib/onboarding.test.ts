import { describe, expect, it } from "vitest";
import {
  hasAgentInstructions,
  isIntegrationsLocked,
  onboardingSteps,
  pendingRequiredSteps,
  type OnboardingState,
} from "@/lib/onboarding";

const empty: OnboardingState = { hasInstructions: false, hasActiveChannel: false, hasCalendar: false, teamSize: 0 };

describe("onboarding", () => {
  it("counts instructions from either the prompt or the business info", () => {
    expect(hasAgentInstructions({ system_prompt: "  ", knowledge_base: null })).toBe(false);
    expect(hasAgentInstructions({ system_prompt: "Seja simpática" })).toBe(true);
    expect(hasAgentInstructions({ knowledge_base: "## Horário\n8h" })).toBe(true);
  });

  it("locks integrations until the AI has instructions", () => {
    expect(isIntegrationsLocked(empty)).toBe(true);
    expect(isIntegrationsLocked({ ...empty, hasInstructions: true })).toBe(false);
  });

  it("never locks out a company that already has a channel running", () => {
    expect(isIntegrationsLocked({ ...empty, hasActiveChannel: true })).toBe(false);
  });

  it("locks the channel and calendar steps, not the first one", () => {
    const steps = onboardingSteps(empty);
    expect(steps.find((s) => s.id === "instructions")?.lockedReason).toBeNull();
    expect(steps.find((s) => s.id === "channel")?.lockedReason).not.toBeNull();
    expect(steps.find((s) => s.id === "calendar")?.lockedReason).not.toBeNull();
  });

  it("only counts instructions and channel as pending required steps", () => {
    expect(pendingRequiredSteps(empty)).toBe(2);
    expect(pendingRequiredSteps({ ...empty, hasInstructions: true })).toBe(1);
    expect(pendingRequiredSteps({ ...empty, hasInstructions: true, hasActiveChannel: true })).toBe(0);
  });

  it("treats the test step as done once a channel is live", () => {
    const steps = onboardingSteps({ ...empty, hasInstructions: true, hasActiveChannel: true });
    expect(steps.find((s) => s.id === "test")?.done).toBe(true);
  });
});
