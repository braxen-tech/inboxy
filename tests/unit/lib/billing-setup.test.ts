import { describe, it, expect } from "vitest";
import { needsBillingSetup } from "@/lib/billing-setup";

describe("needsBillingSetup", () => {
  it("treats a missing subscription_status as no plan yet (setup required)", () => {
    expect(needsBillingSetup({})).toBe(true);
    expect(needsBillingSetup({ subscription_status: null })).toBe(true);
    expect(needsBillingSetup({ subscription_status: "incomplete" })).toBe(true);
    expect(needsBillingSetup({ subscription_status: "trialing" })).toBe(false);
  });

  it("is complete when subscription is active or trialing", () => {
    expect(needsBillingSetup({ subscription_status: "active" })).toBe(false);
    expect(needsBillingSetup({ subscription_status: "trialing" })).toBe(false);
  });

  it("requires checkout when subscription is past_due, canceled, or unpaid", () => {
    expect(needsBillingSetup({ subscription_status: "past_due" })).toBe(true);
    expect(needsBillingSetup({ subscription_status: "canceled" })).toBe(true);
    expect(needsBillingSetup({ subscription_status: "unpaid" })).toBe(true);
  });
});

describe("billingGatePath", () => {
  it("sends a failed payment to billing to update the card", async () => {
    const { billingGatePath, hasPaymentProblem } = await import("@/lib/billing-setup");
    expect(hasPaymentProblem({ subscription_status: "past_due" })).toBe(true);
    expect(billingGatePath("escola", { subscription_status: "past_due" })).toBe("/escola/billing");
    expect(billingGatePath("escola", { subscription_status: "unpaid" })).toBe("/escola/billing");
  });
  it("sends a company without a plan to signup", async () => {
    const { billingGatePath } = await import("@/lib/billing-setup");
    expect(billingGatePath("escola", { subscription_status: null })).toBe("/onboarding?org=escola");
    expect(billingGatePath("escola", { subscription_status: "canceled" })).toBe("/onboarding?org=escola");
  });
});
