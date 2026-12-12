import type { SupabaseClient } from "@supabase/supabase-js";
import type { CatalogError, Product, ProductCatalog } from "@/domain/ports";
import { Err, Ok, type Result } from "@/domain/errors";
import { catalogId, parseCatalogId, storeRecurring } from "@/lib/catalog-ids";

type Row = {
  id: string;
  title: string;
  description: string | null;
  thumbnail_url: string | null;
  price_brl: number | string | null;
  payment_type: string | null;
  billing_cycle?: string | null;
};

function toProduct(kind: "product" | "course", r: Row): Product | null {
  const price = Number(r.price_brl ?? 0);
  if (!(price > 0)) return null;
  const id = catalogId(kind, r.id);
  return {
    id,
    name: r.title,
    description: r.description,
    images: r.thumbnail_url ? [r.thumbnail_url] : [],
    defaultPrice: { id, unitAmount: Math.round(price * 100), currency: "brl", recurring: storeRecurring(r.payment_type, r.billing_cycle ?? null) },
    active: true,
    metadata: { kind: kind === "product" ? "digital_product" : "course" },
  };
}

const matches = (p: Product, q: string) => `${p.name} ${p.description ?? ""}`.toLowerCase().includes(q.toLowerCase());

/**
 * One catalog for the AI: the products and courses the store sells (prices from our database, the same ones the
 * store charges), then any item registered directly in the creator's Stripe account, so nothing sold before breaks.
 */
export class UnifiedCatalogAdapter implements ProductCatalog {
  constructor(
    private db: SupabaseClient,
    private stripeCatalog: ProductCatalog,
  ) {}

  private async storeItems(orgId: string): Promise<Product[]> {
    const [products, courses] = await Promise.all([
      this.db
        .from("digital_products")
        .select("id, title, description, thumbnail_url, price_brl, payment_type, billing_cycle")
        .eq("organization_id", orgId)
        .eq("active", true)
        .is("archived_at", null),
      this.db
        .from("courses")
        .select("id, title, description, thumbnail_url, price_brl, payment_type")
        .eq("organization_id", orgId)
        .eq("active", true)
        .is("archived_at", null),
    ]);
    return [
      ...((products.data ?? []) as Row[]).map((r) => toProduct("product", r)),
      ...((courses.data ?? []) as Row[]).map((r) => toProduct("course", r)),
    ].filter((p): p is Product => p !== null);
  }

  async listProducts(orgId: string, opts?: { query?: string; limit?: number }): Promise<Result<Product[], CatalogError>> {
    const limit = opts?.limit ?? 20;
    const own = (await this.storeItems(orgId)).filter((p) => !opts?.query || matches(p, opts.query));
    const stripe = await this.stripeCatalog.listProducts(orgId, opts);
    // Stripe not connected or failing: the store's own items are still a full answer.
    if (!stripe.ok) return own.length ? Ok(own.slice(0, limit)) : stripe;
    return Ok([...own, ...stripe.value].slice(0, limit));
  }

  async getProduct(orgId: string, productId: string): Promise<Result<Product, CatalogError>> {
    const ref = parseCatalogId(productId);
    if (ref.kind === "stripe") return this.stripeCatalog.getProduct(orgId, ref.id);
    const table = ref.kind === "product" ? "digital_products" : "courses";
    const cols = ref.kind === "product" ? "id, title, description, thumbnail_url, price_brl, payment_type, billing_cycle" : "id, title, description, thumbnail_url, price_brl, payment_type";
    const { data } = await this.db.from(table).select(cols).eq("id", ref.id).eq("organization_id", orgId).eq("active", true).is("archived_at", null).maybeSingle();
    const p = data ? toProduct(ref.kind, data as unknown as Row) : null;
    if (!p) return Err({ code: "PROVIDER_ERROR", message: "Produto indisponível." });
    return Ok(p);
  }
}
