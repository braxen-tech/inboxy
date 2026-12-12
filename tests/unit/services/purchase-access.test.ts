import { describe, expect, it, vi } from "vitest";
import type { SupabaseClient } from "@supabase/supabase-js";
import type Stripe from "stripe";
import { findPurchaseAccess } from "@/application/services/purchase-access";
import { isCheckoutSessionId, purchaseAccessPath } from "@/lib/purchase-access";

const SESSION = "cs_test_a1B2c3D4e5F6g7H8";

type Row = Record<string, string | null>;
const tables: Record<string, Row[]> = {
  organizations: [
    { id: "org-a", stripe_account_id: "acct_a" },
    { id: "org-none", stripe_account_id: null },
  ],
  // Ana is a customer; Bia works at another company (team account) and buys here too.
  users: [
    { id: "u1", email: "ana@example.com", role: "end_user" },
    { id: "u2", email: "bia@example.com", role: "org_owner" },
  ],
};

function fakeDb(): SupabaseClient {
  return {
    from(table: string) {
      const filters: [string, string][] = [];
      const q = {
        select: () => q,
        eq: (col: string, val: string) => {
          filters.push([col, val]);
          return q;
        },
        maybeSingle: async () => ({
          data: (tables[table] ?? []).find((r) => filters.every(([c, v]) => r[c] === v)) ?? null,
        }),
      };
      return q;
    },
  } as unknown as SupabaseClient;
}

function fakeStripe(session: Partial<Stripe.Checkout.Session> | Error) {
  const retrieve = vi.fn(async () => {
    if (session instanceof Error) throw session;
    return session as Stripe.Checkout.Session;
  });
  return { stripe: { checkout: { sessions: { retrieve } } } as unknown as Pick<Stripe, "checkout">, retrieve };
}

describe("purchaseAccessPath", () => {
  it("sends first-time buyers to create the account with the purchase e-mail", () => {
    expect(purchaseAccessPath("tfar", "novo+1@example.com", false)).toBe("/portal/tfar/signup?email=novo%2B1%40example.com");
  });

  it("sends returning buyers to sign in", () => {
    expect(purchaseAccessPath("tfar", "ana@example.com", true)).toBe("/portal/tfar/login?email=ana%40example.com");
  });

  it("falls back to sign-up without an e-mail", () => {
    expect(purchaseAccessPath("tfar", null, false)).toBe("/portal/tfar/signup");
  });
});

describe("isCheckoutSessionId", () => {
  it("accepts Stripe session ids only", () => {
    expect(isCheckoutSessionId(SESSION)).toBe(true);
    expect(isCheckoutSessionId("cs_live_ZZZZZZZZZZZZ")).toBe(true);
    expect(isCheckoutSessionId("{CHECKOUT_SESSION_ID}")).toBe(false);
    expect(isCheckoutSessionId("pi_123")).toBe(false);
    expect(isCheckoutSessionId(null)).toBe(false);
  });
});

describe("findPurchaseAccess", () => {
  it("reads the session on the store's own Stripe account", async () => {
    const { stripe, retrieve } = fakeStripe({ status: "complete", customer_details: { email: " Novo@Example.com " } } as never);
    const r = await findPurchaseAccess(fakeDb(), stripe, "org-a", SESSION);
    expect(r).toEqual({ email: "novo@example.com", hasAccount: false });
    expect(retrieve).toHaveBeenCalledWith(SESSION, {}, { stripeAccount: "acct_a" });
  });

  it("knows a returning buyer", async () => {
    const { stripe } = fakeStripe({ status: "complete", customer_details: { email: "ana@example.com" } } as never);
    expect(await findPurchaseAccess(fakeDb(), stripe, "org-a", SESSION)).toEqual({ email: "ana@example.com", hasAccount: true });
  });

  it("a team member of another company who buys here signs in with the account they have", async () => {
    const { stripe } = fakeStripe({ status: "complete", customer_details: { email: "bia@example.com" } } as never);
    expect(await findPurchaseAccess(fakeDb(), stripe, "org-a", SESSION)).toEqual({ email: "bia@example.com", hasAccount: true });
  });

  it("ignores unpaid, unknown or foreign sessions", async () => {
    expect(await findPurchaseAccess(fakeDb(), fakeStripe({ status: "open", customer_details: { email: "a@b.co" } } as never).stripe, "org-a", SESSION)).toBeNull();
    expect(await findPurchaseAccess(fakeDb(), fakeStripe(new Error("No such checkout.session")).stripe, "org-a", SESSION)).toBeNull();
    expect(await findPurchaseAccess(fakeDb(), fakeStripe({ status: "complete" }).stripe, "org-none", SESSION)).toBeNull();
    expect(await findPurchaseAccess(fakeDb(), fakeStripe({ status: "complete" }).stripe, "org-a", "bogus")).toBeNull();
  });
});
