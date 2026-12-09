import { describe, expect, it } from "vitest";
import { connectedAccountStatus } from "@/lib/connect-status";

describe("creator connected account status", () => {
  it("a brand-new account (merchant configuration applied, onboarding not done) cannot sell", () => {
    expect(connectedAccountStatus({ configuration: { merchant: { capabilities: { card_payments: { status: "pending" } } } } })).toEqual({
      status: "onboarding",
      chargesEnabled: false,
    });
    expect(connectedAccountStatus({ configuration: { merchant: {} } })).toEqual({ status: "onboarding", chargesEnabled: false });
  });

  it("only an active card capability sells", () => {
    expect(connectedAccountStatus({ configuration: { merchant: { capabilities: { card_payments: { status: "active" } } } } })).toEqual({
      status: "active",
      chargesEnabled: true,
    });
  });

  it("restricted and missing accounts cannot sell", () => {
    expect(connectedAccountStatus({ configuration: { merchant: { capabilities: { card_payments: { status: "restricted" } } } } }).chargesEnabled).toBe(false);
    expect(connectedAccountStatus({})).toEqual({ status: "disabled", chargesEnabled: false });
  });
});
