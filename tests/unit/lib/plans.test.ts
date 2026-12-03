import { describe, it, expect } from "vitest";
import {
  PLANS,
  LOOKUP_KNOWLEDGE_TOOL,
  HANDOFF_TOOL,
  resolveAllowedTools,
  resolveEnabledToolsForOrg,
} from "@/lib/plans";

describe("plans", () => {
  it("starter has no integrations", () => {
    expect(PLANS.starter.allowedIntegrations).toEqual([]);
    expect(resolveAllowedTools([])).toEqual([]);
  });

  it("professional resolves cal and store tools", () => {
    const tools = resolveAllowedTools(PLANS.professional.allowedIntegrations);
    expect(tools).toContain("check_calendar_availability");
    expect(tools).toContain("create_checkout");
  });

  it("resolveEnabledToolsForOrg gates by plan and connection", () => {
    const starterOnly = resolveEnabledToolsForOrg({
      subscription_plan: "starter",
      calendarReady: true,
      stripe_account_status: "active",
      stripe_account_id: "acct_test",
    });
    expect(starterOnly).not.toContain("create_checkout");

    const proConnected = resolveEnabledToolsForOrg({
      subscription_plan: "professional",
      calendarReady: true,
      stripe_account_status: "active",
      stripe_account_id: "acct_test",
    });
    expect(proConnected).toContain("create_checkout");
    expect(proConnected).toContain("book_calendar_appointment");

    const proNoCalendar = resolveEnabledToolsForOrg({ subscription_plan: "professional", calendarReady: false });
    expect(proNoCalendar).not.toContain("check_calendar_availability");
  });

  it("always includes transfer_to_human and drops legacy Chatwoot tools", () => {
    const tools = resolveEnabledToolsForOrg({
      subscription_plan: "starter",
      tools_enabled: ["manage_conversation_labels", "update_chatwoot_contact"],
    });
    expect(tools).toContain(HANDOFF_TOOL);
    expect(tools).not.toContain("manage_conversation_labels");
    expect(tools).not.toContain("update_chatwoot_contact");
  });

  it("includes lookup_knowledge when org has indexed documents", () => {
    const tools = resolveEnabledToolsForOrg({
      subscription_plan: "starter",
      hasKbDocuments: true,
    });
    expect(tools).toContain(LOOKUP_KNOWLEDGE_TOOL);
  });
});
