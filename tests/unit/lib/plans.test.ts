import { describe, it, expect } from "vitest";
import {
  PLANS,
  LOOKUP_KNOWLEDGE_TOOL,
  HANDOFF_TOOL,
  resolveAllowedTools,
  resolveEnabledToolsForOrg,
} from "@/lib/plans";

describe("plans", () => {
  it("Essencial has the calendar but not the creator store", () => {
    expect(PLANS.starter.includes).toContain("calendar");
    expect(PLANS.starter.includes).not.toContain("store");
    expect(resolveAllowedTools([])).toEqual([]);
  });

  it("professional resolves cal and store tools", () => {
    const tools = resolveAllowedTools(PLANS.professional.includes.includes("store") ? ["cal", "store"] : ["cal"]);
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

describe("new plans (Essencial, Profissional, Negócio, Conecte sua IA)", () => {
  it("prices, quotas and seats", async () => {
    const { PLANS } = await import("@/lib/plans");
    expect([PLANS.starter.price, PLANS.professional.price, PLANS.business.price, PLANS.byok.price]).toEqual([197, 397, 797, 147]);
    expect([PLANS.starter.messageQuota, PLANS.professional.messageQuota, PLANS.business.messageQuota]).toEqual([1000, 2500, 5000]);
    expect([PLANS.starter.maxMembers, PLANS.professional.maxMembers, PLANS.business.maxMembers, PLANS.byok.maxMembers]).toEqual([2, 5, 15, 5]);
    expect(PLANS.byok.aiIncluded).toBe(false);
  });

  it("hands off to a human on every plan", async () => {
    const { PLAN_IDS, resolveEnabledToolsForOrg, HANDOFF_TOOL } = await import("@/lib/plans");
    for (const plan of PLAN_IDS) expect(resolveEnabledToolsForOrg({ subscription_plan: plan })).toContain(HANDOFF_TOOL);
  });

  it("trial quota is 300 replies, except on byok", async () => {
    const { effectiveMessageQuota } = await import("@/lib/plans");
    expect(effectiveMessageQuota({ subscription_plan: "business", subscription_status: "trialing", message_quota: 5000 })).toBe(300);
    expect(effectiveMessageQuota({ subscription_plan: "business", subscription_status: "active", message_quota: 5000 })).toBe(5000);
    expect(effectiveMessageQuota({ subscription_plan: "byok", subscription_status: "trialing", message_quota: 20000 })).toBe(20000);
    expect(effectiveMessageQuota({ subscription_plan: "starter", subscription_status: "active" })).toBe(1000);
  });

  it("byok without a working key keeps the AI off", async () => {
    const { isMissingOwnAiKey } = await import("@/lib/plans");
    expect(isMissingOwnAiKey({ subscription_plan: "byok" })).toBe(true);
    expect(isMissingOwnAiKey({ subscription_plan: "byok", ai_api_key_enc: "x", ai_key_status: "invalid" })).toBe(true);
    expect(isMissingOwnAiKey({ subscription_plan: "byok", ai_api_key_enc: "x", ai_key_status: "active" })).toBe(false);
    expect(isMissingOwnAiKey({ subscription_plan: "starter" })).toBe(false);
  });

  it("member limit counts the owner", async () => {
    const { canAddMember } = await import("@/lib/plans");
    expect(canAddMember({ subscription_plan: "starter" }, 1)).toBe(true);
    expect(canAddMember({ subscription_plan: "starter" }, 2)).toBe(false);
    expect(canAddMember({ subscription_plan: "business" }, 14)).toBe(true);
  });

  it("unknown or legacy plan values fall back to the Atendimento plan", async () => {
    const { getPlan, isPlanId } = await import("@/lib/plans");
    expect(getPlan("free").name).toBe("Atendimento");
    expect(getPlan(null).name).toBe("Atendimento");
    expect(isPlanId("byok")).toBe(true);
    expect(isPlanId("free")).toBe(false);
  });

  it("annual price is 10 months and lookup keys are stable", async () => {
    const { planCyclePrice, stripeLookupKey } = await import("@/lib/plans");
    expect(planCyclePrice("professional", "annual")).toBe(3970);
    expect(planCyclePrice("professional", "monthly")).toBe(397);
    expect(stripeLookupKey("byok", "annual")).toBe("inboxy_byok_annual");
  });
});

describe("trialDaysLeft", () => {
  it("counts whole days and is null outside the trial", async () => {
    const { trialDaysLeft } = await import("@/lib/plans");
    const now = Date.parse("2026-12-04T12:00:00Z");
    expect(trialDaysLeft({ subscription_status: "trialing", trial_ends_at: "2026-12-18T12:00:00Z" }, now)).toBe(14);
    expect(trialDaysLeft({ subscription_status: "trialing", trial_ends_at: "2026-12-01T00:00:00Z" }, now)).toBe(0);
    expect(trialDaysLeft({ subscription_status: "active", trial_ends_at: "2026-12-18T12:00:00Z" }, now)).toBeNull();
  });
});

describe("PLAN_COMPARISON", () => {
  it("has a value for every plan in every row", async () => {
    const { PLAN_COMPARISON, PLAN_IDS } = await import("@/lib/plans");
    for (const group of PLAN_COMPARISON) {
      for (const row of group.rows) {
        for (const id of PLAN_IDS) expect(row.values[id], `${row.label} / ${id}`).toBeDefined();
      }
    }
  });

  it("matches the plan limits it shows", async () => {
    const { PLAN_COMPARISON, PLANS } = await import("@/lib/plans");
    const rows = PLAN_COMPARISON.flatMap((g) => g.rows);
    const users = rows.find((r) => r.label === "Usuários")!;
    expect(users.values.professional).toBe(String(PLANS.professional.maxMembers));
    const payments = rows.find((r) => r.label.startsWith("Cobrança pelo chat"))!;
    expect(payments.values.starter).toBe(PLANS.starter.includes.includes("chat_payments"));
    expect(payments.values.professional).toBe(PLANS.professional.includes.includes("chat_payments"));
    const handoff = rows.find((r) => r.label.startsWith("Transferência da IA"))!;
    expect(Object.values(handoff.values).every((v) => v === true)).toBe(true);
  });
});
