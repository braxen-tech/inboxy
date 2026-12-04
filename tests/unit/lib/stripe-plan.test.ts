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
