import { describe, expect, it } from "vitest";
import {
  countedSales,
  netReceivedCents,
  ledgerStatus,
  receivedCents,
  sourceFromMetadata,
  stripeChargeToPayment,
  type StripeChargeLike,
} from "@/lib/payments-ledger";

const charge = (over: Partial<StripeChargeLike> = {}): StripeChargeLike => ({
  id: "ch_1",
  amount: 9700,
  amount_refunded: 0,
  currency: "brl",
  status: "succeeded",
  paid: true,
  disputed: false,
  created: 1_797_000_000,
  description: null,
  metadata: { productId: "p1" },
  billing_details: { email: "a@b.com" },
  balance_transaction: { fee: 480 },
  ...over,
});

describe("payments ledger", () => {
  it("reads the sale's origin from checkout metadata", () => {
    expect(sourceFromMetadata({ orderId: "x", productId: "p" })).toBe("chat");
    expect(sourceFromMetadata({ courseId: "c" })).toBe("course");
    expect(sourceFromMetadata({ productId: "p" })).toBe("store");
    expect(sourceFromMetadata({})).toBe("other");
    expect(sourceFromMetadata(null)).toBe("other");
  });

  it("derives the status from refunds, disputes and failures", () => {
    expect(ledgerStatus({ gross: 100, refunded: 0, disputed: false, succeeded: true })).toBe("paid");
    expect(ledgerStatus({ gross: 100, refunded: 30, disputed: false, succeeded: true })).toBe("partially_refunded");
    expect(ledgerStatus({ gross: 100, refunded: 100, disputed: false, succeeded: true })).toBe("refunded");
    expect(ledgerStatus({ gross: 100, refunded: 0, disputed: true, succeeded: true })).toBe("disputed");
    expect(ledgerStatus({ gross: 100, refunded: 0, disputed: false, succeeded: false })).toBe("failed");
  });

  it("maps a Stripe charge to a ledger row", () => {
    const row = stripeChargeToPayment("org", charge({ metadata: { orderId: "6f1c2d3e-1a2b-4c5d-8e9f-0a1b2c3d4e5f" } }));
    expect(row).toMatchObject({
      organization_id: "org",
      provider: "stripe",
      external_id: "ch_1",
      source: "chat",
      status: "paid",
      gross_cents: 9700,
      fee_cents: 480,
      customer_email: "a@b.com",
      order_id: "6f1c2d3e-1a2b-4c5d-8e9f-0a1b2c3d4e5f",
      paid_at: new Date(1_797_000_000_000).toISOString(),
    });
    expect(stripeChargeToPayment("org", charge({ metadata: { orderId: "not-a-uuid" } })).order_id).toBeNull();
    expect(stripeChargeToPayment("org", charge({ balance_transaction: "txn_1" })).fee_cents).toBeNull();
  });

  it("adds up what stayed and ignores failed charges", () => {
    const rows = [
      { status: "paid" as const, gross_cents: 1000, refunded_cents: 0 },
      { status: "partially_refunded" as const, gross_cents: 1000, refunded_cents: 400 },
      { status: "refunded" as const, gross_cents: 500, refunded_cents: 500 },
      { status: "failed" as const, gross_cents: 9999, refunded_cents: 0 },
    ];
    expect(receivedCents(rows)).toBe(1600);
    expect(countedSales(rows)).toBe(2);
  });

  it("subtracts fees for the net amount", () => {
    const rows = [
      { status: "paid" as const, gross_cents: 1999, refunded_cents: 0, fee_cents: 319 },
      { status: "paid" as const, gross_cents: 999, refunded_cents: 0, fee_cents: null },
      { status: "failed" as const, gross_cents: 500, refunded_cents: 0, fee_cents: 50 },
    ];
    expect(netReceivedCents(rows)).toBe(1680 + 999);
  });
});
