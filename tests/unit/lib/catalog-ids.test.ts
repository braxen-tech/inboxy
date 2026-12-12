import { describe, expect, it } from "vitest";
import { catalogId, parseCatalogId, storeRecurring } from "@/lib/catalog-ids";
import { UnifiedCatalogAdapter } from "@/infrastructure/adapters/catalog/unified-catalog-adapter";
import { Ok } from "@/domain/errors";
import type { Product, ProductCatalog } from "@/domain/ports";

const U = "123e4567-e89b-12d3-a456-426614174000";

describe("catalog ids", () => {
  it("round-trips store products and courses", () => {
    expect(parseCatalogId(catalogId("product", U))).toEqual({ kind: "product", id: U });
    expect(parseCatalogId(catalogId("course", U))).toEqual({ kind: "course", id: U });
  });
  it("treats anything else as a Stripe item", () => {
    expect(parseCatalogId("prod_ABC")).toEqual({ kind: "stripe", id: "prod_ABC" });
    expect(parseCatalogId("dp_not-a-uuid")).toEqual({ kind: "stripe", id: "dp_not-a-uuid" });
  });
  it("maps store billing to the catalog interval", () => {
    expect(storeRecurring("one_time", null)).toBeNull();
    expect(storeRecurring("recurring", "yearly")).toEqual({ interval: "year", intervalCount: 1 });
    expect(storeRecurring("recurring", "monthly")).toEqual({ interval: "month", intervalCount: 1 });
  });
});

/** Minimal Supabase stub: from(table) returns rows for that table, whatever the filters. */
function db(tables: Record<string, unknown[]>) {
  return {
    from(table: string) {
      const rows = tables[table] ?? [];
      const q = {
        select: () => q,
        eq: () => q,
        is: () => q,
        maybeSingle: async () => ({ data: rows[0] ?? null }),
        then: (res: (v: { data: unknown[] }) => unknown) => Promise.resolve({ data: rows }).then(res),
      };
      return q;
    },
  } as never;
}

const stripeItem: Product = { id: "prod_X", name: "Camiseta", description: null, images: [], defaultPrice: { id: "price_X", unitAmount: 5000, currency: "brl", recurring: null }, active: true, metadata: {} };
const stripe: ProductCatalog = { listProducts: async () => Ok([stripeItem]), getProduct: async () => Ok(stripeItem) };
const stripeDown: ProductCatalog = { listProducts: async () => ({ ok: false, error: { code: "AUTH_FAILED", message: "x" } }) as never, getProduct: stripe.getProduct };

describe("unified catalog", () => {
  const tables = {
    digital_products: [
      { id: U, title: "E-book", description: "Guia", thumbnail_url: null, price_brl: "19.90", payment_type: "one_time", billing_cycle: null },
      { id: "free", title: "Grátis", description: null, thumbnail_url: null, price_brl: 0, payment_type: "one_time" },
    ],
    courses: [{ id: U, title: "Curso", description: null, thumbnail_url: "https://x/c.png", price_brl: 97, payment_type: "one_time" }],
  };

  it("lists the store's items first, with database prices, then Stripe items; skips free items", async () => {
    const r = await new UnifiedCatalogAdapter(db(tables), stripe).listProducts("org");
    expect(r.ok && r.value.map((p) => [p.id, p.defaultPrice?.unitAmount])).toEqual([
      [`dp_${U}`, 1990],
      [`course_${U}`, 9700],
      ["prod_X", 5000],
    ]);
  });

  it("still answers with the store's items when Stripe fails", async () => {
    const r = await new UnifiedCatalogAdapter(db(tables), stripeDown).listProducts("org");
    expect(r.ok && r.value.length).toBe(2);
  });

  it("filters by query", async () => {
    const r = await new UnifiedCatalogAdapter(db(tables), stripe).listProducts("org", { query: "curso" });
    expect(r.ok && r.value.map((p) => p.name)).toEqual(["Curso", "Camiseta"].slice(0, 1).concat("Camiseta"));
  });

  it("resolves a store id from the database and a Stripe id from Stripe", async () => {
    const a = await new UnifiedCatalogAdapter(db(tables), stripe).getProduct("org", `dp_${U}`);
    expect(a.ok && a.value.name).toBe("E-book");
    const b = await new UnifiedCatalogAdapter(db(tables), stripe).getProduct("org", "prod_X");
    expect(b.ok && b.value.name).toBe("Camiseta");
    const c = await new UnifiedCatalogAdapter(db({}), stripe).getProduct("org", `course_${U}`);
    expect(c.ok).toBe(false);
  });
});
