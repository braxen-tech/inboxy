import { describe, expect, it, vi } from "vitest";
import type { SupabaseClient } from "@supabase/supabase-js";
import { chargedOrders, inboundContactPatch, paymentFacts } from "@/lib/leads";
import { markLeadsUnsubscribed } from "@/application/services/leads";

const base = { name: "Maria Silva", profile_name: "Mari", email: "maria@ex.com", metadata: { telegram_user_id: "1" } };

describe("inboundContactPatch", () => {
  it("keeps the registered name and e-mail; only the channel's display name refreshes", () => {
    expect(inboundContactPatch(base, { senderName: "Mari 🌸", email: "outro@ex.com" })).toEqual({ profile_name: "Mari 🌸" });
  });

  it("fills a missing name and e-mail (normalized)", () => {
    expect(
      inboundContactPatch({ ...base, name: null, email: null }, { senderName: "Mari", email: "  Maria@Ex.com " }),
    ).toEqual({ name: "Mari", email: "maria@ex.com" });
  });

  it("returns nothing when nothing changed", () => {
    expect(inboundContactPatch(base, { senderName: "Mari", metadata: { telegram_user_id: "1" } })).toEqual({});
    expect(inboundContactPatch(base, { senderName: "  " })).toEqual({});
  });

  it("merges new channel identifiers into the metadata", () => {
    expect(inboundContactPatch(base, { metadata: { whatsapp_wa_id: "55" } })).toEqual({
      metadata: { telegram_user_id: "1", whatsapp_wa_id: "55" },
    });
  });
});

describe("chargedOrders", () => {
  const orders = [
    { status: "paid", total_amount: 5000, stripe_checkout_session_id: "cs_1" },
    { status: "draft", total_amount: 900 },
    { status: "cancelled", total_amount: 100, payment_connection_id: "pc", external_charge_id: null },
    { status: "pending", total_amount: 300, payment_connection_id: "pc", external_charge_id: "ch_1" },
  ];

  it("counts Stripe checkouts and provider charges, not carts or charges the provider never created", () => {
    expect(chargedOrders(orders).map((o) => o.total_amount)).toEqual([5000, 300]);
  });

  it("a Stripe sale in the chat makes the lead a customer", () => {
    expect(paymentFacts(chargedOrders(orders))).toEqual({ paidCount: 1, paidTotalCents: 5000, status: "cliente" });
  });
});

describe("markLeadsUnsubscribed", () => {
  function fakeDb() {
    const calls: { method: string; args: unknown[] }[] = [];
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    const b: any = {};
    for (const m of ["update", "eq", "is"]) b[m] = (...args: unknown[]) => (calls.push({ method: m, args }), b);
    b.then = (res: (v: unknown) => unknown) => Promise.resolve({ error: null }).then(res);
    const from = vi.fn(() => b);
    return { db: { from } as unknown as SupabaseClient, calls, from };
  }

  it("revokes consent of the company's leads with that e-mail", async () => {
    const { db, calls, from } = fakeDb();
    await markLeadsUnsubscribed(db, { orgId: "org-1", email: " Maria@Ex.com " });
    expect(from).toHaveBeenCalledWith("contacts");
    expect(calls[0]).toMatchObject({ method: "update", args: [expect.objectContaining({ email_consent: false })] });
    expect(calls).toContainEqual({ method: "eq", args: ["organization_id", "org-1"] });
    expect(calls).toContainEqual({ method: "eq", args: ["email", "maria@ex.com"] });
  });

  it("ignores an invalid e-mail", async () => {
    const { db, from } = fakeDb();
    await markLeadsUnsubscribed(db, { orgId: "org-1", email: "nope" });
    expect(from).not.toHaveBeenCalled();
  });
});
