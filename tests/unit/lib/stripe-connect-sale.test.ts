import { describe, expect, it } from "vitest";
import { saleBelongsToOrg } from "@/lib/stripe-connect-sale";
import { platformFeeAmount, platformFeePercent } from "@/infrastructure/adapters/stripe/payment-adapter";

describe("saleBelongsToOrg", () => {
  it("accepts only the company's own connected account", () => {
    expect(saleBelongsToOrg("acct_A", "acct_A")).toBe(true);
    expect(saleBelongsToOrg("acct_A", "acct_B")).toBe(false);
    expect(saleBelongsToOrg(null, "acct_A")).toBe(false);
    expect(saleBelongsToOrg("acct_A", undefined)).toBe(false);
  });
});

describe("platform fee", () => {
  it("uses the configured percent and falls back to 10 on invalid values", () => {
    expect(platformFeePercent("5")).toBe(5);
    expect(platformFeePercent("abc")).toBe(10);
    expect(platformFeePercent("150")).toBe(10);
    expect(platformFeeAmount(19700, 10)).toBe(1970);
    expect(platformFeeAmount(999, 0)).toBe(0);
  });
});
