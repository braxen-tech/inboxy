import { describe, it, expect } from "vitest";
import { parseLookupKey, planFromSubscription, subscriptionPeriodEnd } from "@/lib/stripe-plan";

describe("stripe-plan", () => {
  it("parses lookup keys", () => {
    expect(parseLookupKey("inboxy_professional_annual")).toEqual({ plan: "professional", interval: "annual" });
    expect(parseLookupKey("inboxy_free_monthly")).toBeNull();
    expect(parseLookupKey(null)).toBeNull();
  });

  it("prefers the price lookup key over checkout metadata (plan changed in the portal)", () => {
    const sub = {
      metadata: { plan: "starter" },
      items: { data: [{ price: { lookup_key: "inboxy_business_monthly", recurring: { interval: "month" } } }] },
    };
    expect(planFromSubscription(sub)).toEqual({ plan: "business", interval: "monthly" });
  });

  it("falls back to metadata and the price interval", () => {
    const sub = { metadata: { plan: "byok" }, items: { data: [{ price: { lookup_key: null, recurring: { interval: "year" } } }] } };
    expect(planFromSubscription(sub)).toEqual({ plan: "byok", interval: "annual" });
    expect(planFromSubscription({ metadata: {} })).toEqual({ plan: "starter", interval: "monthly" });
  });

  it("reads the period end from the item (current API) or the subscription (older)", () => {
    expect(subscriptionPeriodEnd({ items: { data: [{ current_period_end: 100 }] } })).toBe(100_000);
    expect(subscriptionPeriodEnd({ current_period_end: 50 })).toBe(50_000);
    expect(subscriptionPeriodEnd({})).toBeNull();
  });
});

describe("subscriptionCancelAt", () => {
  it("uses cancel_at when Stripe sets it", async () => {
    const { subscriptionCancelAt } = await import("@/lib/stripe-plan");
    expect(subscriptionCancelAt({ cancel_at: 1_799_347_033, cancel_at_period_end: false })).toBe(1_799_347_033_000);
  });
  it("falls back to the period end when cancel_at_period_end is set", async () => {
    const { subscriptionCancelAt } = await import("@/lib/stripe-plan");
    expect(
      subscriptionCancelAt({ cancel_at: null, cancel_at_period_end: true, items: { data: [{ current_period_end: 100 }] } }),
    ).toBe(100_000);
  });
  it("returns null when the subscription renews", async () => {
    const { subscriptionCancelAt } = await import("@/lib/stripe-plan");
    expect(subscriptionCancelAt({ cancel_at: null, cancel_at_period_end: false })).toBeNull();
  });
});

describe("isStaleSubscriptionEvent", () => {
  it("ignores events from another subscription while the current one is live", async () => {
    const { isStaleSubscriptionEvent } = await import("@/lib/stripe-plan");
    expect(isStaleSubscriptionEvent({ stripe_subscription_id: "sub_new", subscription_status: "active" }, "sub_old")).toBe(true);
    expect(isStaleSubscriptionEvent({ stripe_subscription_id: "sub_new", subscription_status: "past_due" }, "sub_old")).toBe(true);
  });
  it("accepts the current subscription, a first one, or a new one after the old ended", async () => {
    const { isStaleSubscriptionEvent } = await import("@/lib/stripe-plan");
    expect(isStaleSubscriptionEvent({ stripe_subscription_id: "sub_a", subscription_status: "active" }, "sub_a")).toBe(false);
    expect(isStaleSubscriptionEvent({ stripe_subscription_id: null, subscription_status: null }, "sub_a")).toBe(false);
    expect(isStaleSubscriptionEvent({ stripe_subscription_id: "sub_old", subscription_status: "canceled" }, "sub_new")).toBe(false);
  });
});
