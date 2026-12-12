import { describe, expect, it } from "vitest";
import { accountDisplayNameUpdate, connectedAccountStatus, missingLocalCapabilities } from "@/lib/connect-status";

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

describe("missingLocalCapabilities", () => {
  it("asks for Pix and boleto when the account only has card", () => {
    expect(missingLocalCapabilities({ card_payments: { requested: true, status: "active" } })).toEqual([
      "pix_payments",
      "boleto_payments",
    ]);
    expect(missingLocalCapabilities(undefined)).toEqual(["pix_payments", "boleto_payments"]);
  });

  it("does not ask again once requested, whatever Stripe decided", () => {
    expect(
      missingLocalCapabilities({ pix_payments: { requested: true, status: "pending" }, boleto_payments: { requested: true } }),
    ).toEqual([]);
  });
});

describe("accountDisplayNameUpdate", () => {
  it("replaces the internal placeholder with the company name", () => {
    expect(accountDisplayNameUpdate("Org ebd9181e-86d3-4253-b7d1-c36b144e939e", "TFAR")).toBe("TFAR");
    expect(accountDisplayNameUpdate(null, "TFAR")).toBe("TFAR");
  });

  it("keeps a name the creator set and does nothing without a company name", () => {
    expect(accountDisplayNameUpdate("Loja da Ju", "TFAR")).toBeNull();
    expect(accountDisplayNameUpdate("TFAR", "TFAR")).toBeNull();
    expect(accountDisplayNameUpdate("Org ebd9181e-86d3-4253-b7d1-c36b144e939e", "  ")).toBeNull();
  });
});
