import { beforeEach, describe, expect, it, vi } from "vitest";
import type { SupabaseClient } from "@supabase/supabase-js";

const people = vi.hoisted(() => ({ list: [] as { email: string; name: string | null; unsubscribed: boolean }[] }));
const sent = vi.hoisted(() => ({ calls: [] as { to: string; subject: string }[], ok: true }));

vi.mock("@/application/services/audience", () => ({ loadPeople: async () => people.list }));
vi.mock("@/application/use-cases/send-broadcast", () => ({
  renderBroadcast: async () => ({ html: "<p>x</p>", text: "x", url: "https://u" }),
}));
vi.mock("@/lib/send-email", () => ({
  sendAudienceEmail: async (i: { to: string; subject: string }) => {
    sent.calls.push({ to: i.to, subject: i.subject });
    return sent.ok;
  },
}));
vi.mock("@/infrastructure/adapters/stripe/client", () => ({ getStripe: () => ({ promotionCodes: { update: async () => ({}) } }) }));

import { updateCatalogItem } from "@/application/services/catalog-items";
import { sendEmailToPerson } from "@/application/services/person-email";
import { setStoreDiscountActive } from "@/application/services/store-discounts";

/** Supabase stand-in: records chained calls; awaiting resolves to `result(table)`. */
function fakeDb(result: (table: string) => { data: unknown; error?: unknown }) {
  const calls: { table: string; method: string; args: unknown[] }[] = [];
  const db = {
    from(table: string) {
      const proxy: unknown = new Proxy(
        {},
        {
          get(_t, prop: string) {
            if (prop === "then") return (resolve: (v: unknown) => void) => resolve({ error: null, ...result(table) });
            if (prop === "maybeSingle" || prop === "single") return () => Promise.resolve({ error: null, ...result(table) });
            return (...args: unknown[]) => {
              calls.push({ table, method: prop, args });
              return proxy;
            };
          },
        },
      );
      return proxy;
    },
    auth: { admin: { getUserById: async () => ({ data: { user: { email: "dono@acme.com" } } }) } },
  };
  return { db: db as unknown as SupabaseClient, calls };
}

const ID = "6f1c2b1e-5d2a-4b8e-9a51-1f2d3c4b5a69";

describe("updateCatalogItem", () => {
  it("updates only the fields sent, inside the company", async () => {
    const { db, calls } = fakeDb(() => ({ data: { id: ID, billing_cycle: null } }));
    expect(await updateCatalogItem(db, "org-1", "digital_product", ID, { priceBrl: 49.9, paymentType: "recurring" })).toEqual({ ok: true });
    const update = calls.find((c) => c.method === "update")!.args[0] as Record<string, unknown>;
    expect(update).toMatchObject({ price_brl: 49.9, payment_type: "recurring", billing_cycle: "monthly" });
    expect(update).not.toHaveProperty("title");
    expect(calls.filter((c) => c.method === "eq" && c.args[0] === "organization_id").every((c) => c.args[1] === "org-1")).toBe(true);
  });

  it("validates like the screen and refuses another company's item", async () => {
    expect(await updateCatalogItem(fakeDb(() => ({ data: { id: ID } })).db, "org-1", "course", ID, { title: "" })).toEqual({ ok: false, error: "titleRequired" });
    expect(await updateCatalogItem(fakeDb(() => ({ data: null })).db, "org-1", "course", ID, { title: "Novo" })).toEqual({ ok: false, error: "contentNotFound" });
    expect(await updateCatalogItem(fakeDb(() => ({ data: null })).db, "org-1", "course", ID, {})).toEqual({ ok: false, error: "invalidData" });
  });
});

describe("setStoreDiscountActive", () => {
  const org = { id: "org-1", slug: "acme", stripe_account_id: "acct_1" };

  it("won't turn an expired coupon back on", async () => {
    const { db } = fakeDb(() => ({ data: { id: ID, expires_at: "2020-01-01T00:00:00Z", max_uses: null, uses_count: 0, stripe_promo_code_id: null } }));
    expect(await setStoreDiscountActive(db, org, ID, true)).toEqual({ ok: false, error: "anExpiredDiscountCan" });
  });

  it("turns off within the company", async () => {
    const { db, calls } = fakeDb(() => ({ data: { id: ID, expires_at: null, max_uses: null, uses_count: 0, stripe_promo_code_id: "promo_1" } }));
    expect(await setStoreDiscountActive(db, org, ID, false)).toEqual({ ok: true });
    expect(calls).toContainEqual({ table: "store_discounts", method: "update", args: [{ active: false }] });
    expect(calls).toContainEqual({ table: "store_discounts", method: "eq", args: ["organization_id", "org-1"] });
  });
});

describe("sendEmailToPerson", () => {
  beforeEach(() => {
    sent.calls = [];
    sent.ok = true;
    people.list = [
      { email: "Ana@x.com", name: "Ana", unsubscribed: false },
      { email: "bia@x.com", name: "Bia", unsubscribed: true },
    ];
  });
  const db = () => fakeDb(() => ({ data: { name: "Acme", store_display_name: null, owner_user_id: "u1" } })).db;
  const mail = { subject: "Oi", text: "Tudo bem?" };

  it("e-mails one person of the audience", async () => {
    expect(await sendEmailToPerson(db(), "org-1", { ...mail, to: "ana@x.com" })).toEqual({ ok: true, to: "Ana@x.com" });
    expect(sent.calls).toEqual([{ to: "Ana@x.com", subject: "Oi" }]);
  });

  it("never e-mails strangers or people who unsubscribed", async () => {
    expect(await sendEmailToPerson(db(), "org-1", { ...mail, to: "zed@x.com" })).toEqual({ ok: false, error: "notInAudience" });
    expect(await sendEmailToPerson(db(), "org-1", { ...mail, to: "bia@x.com" })).toEqual({ ok: false, error: "unsubscribed" });
    expect(sent.calls).toEqual([]);
  });
});
