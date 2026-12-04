import { describe, expect, it, vi } from "vitest";

vi.mock("@/infrastructure/events/get-event-bus", () => ({ getEventBus: () => ({ publish: vi.fn() }) }));

import { describeItems, priceItems } from "@/application/services/chat-payments";
import {
  chatChargeReference,
  parseChatChargeReference,
  resolvePlatformFeePercent,
} from "@/lib/chat-charge-ref";
import { AsaasChatPaymentProvider } from "@/infrastructure/adapters/asaas/chat-payment-provider";
import { resolveEnabledToolsForOrg } from "@/lib/plans";

const services = [
  { id: "s1", name: "Banho", description: null, price_cents: 6000 },
  { id: "s2", name: "Tosa", description: null, price_cents: 8000 },
];

describe("priceItems", () => {
  it("prices from the service table", () => {
    const r = priceItems(services, [
      { serviceId: "s1", quantity: 2 },
      { serviceId: "s2", quantity: 1 },
    ]);
    expect(r).toMatchObject({ ok: true, totalCents: 20000 });
    if (r.ok) expect(describeItems(r.items)).toBe("2x Banho, Tosa");
  });

  it("rejects unknown/inactive services and bad quantities", () => {
    expect(priceItems(services, [{ serviceId: "other-org", quantity: 1 }]).ok).toBe(false);
    expect(priceItems(services, [{ serviceId: "s1", quantity: 0 }]).ok).toBe(false);
    expect(priceItems(services, [{ serviceId: "s1", quantity: 51 }]).ok).toBe(false);
    expect(priceItems(services, []).ok).toBe(false);
  });
});

describe("chat charge reference", () => {
  const id = "0b5f6f1e-3c1a-4c5d-9a77-0a1b2c3d4e5f";
  it("round-trips", () => {
    expect(parseChatChargeReference(chatChargeReference(id))).toBe(id);
  });
  it("ignores foreign references", () => {
    expect(parseChatChargeReference("store:abc")).toBeNull();
    expect(parseChatChargeReference("chat:not-a-uuid")).toBeNull();
    expect(parseChatChargeReference(null)).toBeNull();
  });
});

describe("resolvePlatformFeePercent", () => {
  it("uses org override, then env, clamped", () => {
    expect(resolvePlatformFeePercent(3, "5")).toBe(3);
    expect(resolvePlatformFeePercent(null, "5")).toBe(5);
    expect(resolvePlatformFeePercent(null, undefined)).toBe(0);
    expect(resolvePlatformFeePercent(80, undefined)).toBe(50);
    expect(resolvePlatformFeePercent("-1", undefined)).toBe(0);
  });
});

describe("Asaas parseWebhook", () => {
  const provider = new AsaasChatPaymentProvider();
  const conn = { connectionId: "c", orgId: "o", apiKey: "k", webhookSecret: "secret", externalAccountId: null };
  const body = {
    id: "evt_1",
    event: "PAYMENT_RECEIVED",
    payment: { id: "pay_1", value: 60, externalReference: "chat:x", paymentLink: "lnk_1" },
  };

  it("rejects a wrong token", () => {
    const r = provider.parseWebhook(conn, new Headers({ "asaas-access-token": "nope" }), body);
    expect(r.ok).toBe(false);
  });

  it("normalizes a paid event", () => {
    const r = provider.parseWebhook(conn, new Headers({ "asaas-access-token": "secret" }), body);
    expect(r).toMatchObject({
      ok: true,
      value: { eventId: "asaas:evt_1", reference: "chat:x", externalChargeId: "lnk_1", status: "paid", paidAmountCents: 6000 },
    });
  });

  it("ignores unrelated events", () => {
    const r = provider.parseWebhook(conn, new Headers({ "asaas-access-token": "secret" }), { event: "ACCOUNT_STATUS_UPDATED" });
    expect(r).toMatchObject({ ok: true, value: null });
  });
});

describe("resolveEnabledToolsForOrg payments", () => {
  it("enables payment tools only when ready", () => {
    expect(resolveEnabledToolsForOrg({ subscription_plan: "professional", chatPaymentsReady: true })).toContain("create_payment_link");
    expect(resolveEnabledToolsForOrg({ subscription_plan: "professional", chatPaymentsReady: false })).not.toContain("create_payment_link");
    // Cobrança pelo chat is Profissional and up.
    expect(resolveEnabledToolsForOrg({ subscription_plan: "starter", chatPaymentsReady: true })).not.toContain("create_payment_link");
  });
});
