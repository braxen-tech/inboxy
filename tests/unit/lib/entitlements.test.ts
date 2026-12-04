import { describe, it, expect } from "vitest";
import { canAddMember, effectiveMessageQuota, hasFeature, PLAN_COMPARISON, PLANS, resolveEnabledToolsForOrg, resolveEntitlements } from "@/lib/plans";
import { FEATURE_KEYS, parseFeatureOverrides } from "@/lib/plan-features";

describe("entitlements", () => {
  it("follows the plan when there is no exception", () => {
    expect(hasFeature({ subscription_plan: "starter" }, "chat_payments")).toBe(false);
    expect(hasFeature({ subscription_plan: "professional" }, "chat_payments")).toBe(true);
  });

  it("grants and removes features per company", () => {
    const org = { subscription_plan: "starter", feature_overrides: { features: { chat_payments: true, followup: false } } };
    expect(hasFeature(org, "chat_payments")).toBe(true);
    expect(hasFeature(org, "followup")).toBe(false);
  });

  it("replaces limits per company, also during the trial", () => {
    const org = { subscription_plan: "starter", subscription_status: "trialing", feature_overrides: { limits: { maxMembers: 10, messageQuota: 5000 } } };
    expect(resolveEntitlements(org).maxMembers).toBe(10);
    expect(canAddMember(org, 9)).toBe(true);
    expect(effectiveMessageQuota(org)).toBe(5000);
    expect(effectiveMessageQuota({ subscription_plan: "starter", subscription_status: "trialing" })).toBe(300);
  });

  it("ignores bad override data", () => {
    expect(parseFeatureOverrides({ features: { nope: true, leads: "yes" }, limits: { maxMembers: -1 } })).toEqual({});
    expect(parseFeatureOverrides(null)).toEqual({});
  });

  it("gives the AI only the tools of granted features", () => {
    const base = { stripe_account_status: "active", stripe_account_id: "acct_1", calendarReady: true, chatPaymentsReady: true };
    const starter = resolveEnabledToolsForOrg({ ...base, subscription_plan: "starter", tools_enabled: ["create_checkout"] });
    expect(starter).not.toContain("create_checkout");
    expect(starter).not.toContain("create_payment_link");
    const granted = resolveEnabledToolsForOrg({ ...base, subscription_plan: "starter", feature_overrides: { features: { store: true, chat_payments: true } } });
    expect(granted).toContain("create_checkout");
    expect(granted).toContain("create_payment_link");
    const noCalendar = resolveEnabledToolsForOrg({ ...base, subscription_plan: "business", feature_overrides: { features: { calendar: false } } });
    expect(noCalendar).not.toContain("book_calendar_appointment");
  });

  it("shows every catalog feature in the comparison, from the plans", () => {
    const rows = PLAN_COMPARISON.flatMap((g) => g.rows);
    const store = rows.find((r) => r.label === "Loja de produtos no chat")!;
    expect(store.values.starter).toBe(false);
    expect(store.values.professional).toBe(PLANS.professional.includes.includes("store"));
    expect(rows.find((r) => r.label === "Suporte")!.values.business).toBe("Prioritário");
    expect(FEATURE_KEYS.length).toBeGreaterThan(10);
  });
});
