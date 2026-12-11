import type { SupabaseClient } from "@supabase/supabase-js";
import {
  type CheckoutExtraOffer,
  type ExtraCandidate,
  type ExtraKind,
  billingInterval,
  extraPrice,
  isEligibleExtra,
  MAX_CHECKOUT_EXTRAS,
  sameCycleExtras,
} from "@/lib/checkout-extras";

type Db = SupabaseClient;

interface CatalogItem extends ExtraCandidate {
  imageUrl: string | null;
}

/** Products and courses of a company, in the shape the extras rules expect. */
export async function listExtraCatalog(db: Db, orgId: string): Promise<CatalogItem[]> {
  const [{ data: products }, { data: courses }] = await Promise.all([
    db.from("digital_products").select("id, title, price_brl, payment_type, billing_cycle, active, thumbnail_url").eq("organization_id", orgId).is("archived_at", null),
    db.from("courses").select("id, title, price_brl, payment_type, active, thumbnail_url").eq("organization_id", orgId).is("archived_at", null),
  ]);
  const map = (kind: ExtraKind) => (r: Record<string, unknown>): CatalogItem => ({
    kind,
    id: r.id as string,
    title: (r.title as string) ?? "",
    priceBrl: r.price_brl == null ? null : Number(r.price_brl),
    paymentType: (r.payment_type as string | null) ?? "one_time",
    billingCycle: (r.billing_cycle as string | null | undefined) ?? null,
    active: Boolean(r.active),
    imageUrl: (r.thumbnail_url as string | null) ?? null,
  });
  return [...(products ?? []).map(map("product")), ...(courses ?? []).map(map("course"))];
}

/** Extras configured for a product or course, without checking whether they can still be sold. */
export async function listConfiguredExtras(db: Db, orgId: string, source: { kind: ExtraKind; id: string }) {
  const { data } = await db
    .from("checkout_extras")
    .select("extra_kind, extra_id, price_brl, position")
    .eq("organization_id", orgId)
    .eq("source_kind", source.kind)
    .eq("source_id", source.id)
    .order("position", { ascending: true });
  return (data ?? []).map((r) => ({
    kind: r.extra_kind as ExtraKind,
    id: r.extra_id as string,
    priceBrl: r.price_brl == null ? null : Number(r.price_brl),
  }));
}

/**
 * What the sales page offers next to the buy button. Items that stopped being sellable (paused, archived, free) or
 * that bill on another cycle than the checkout are skipped, and prices always come from the database, never from
 * the buyer's browser.
 */
export async function getCheckoutExtras(
  db: Db,
  orgId: string,
  source: { kind: ExtraKind; id: string; interval: ReturnType<typeof billingInterval> },
): Promise<CheckoutExtraOffer[]> {
  const configured = await listConfiguredExtras(db, orgId, source);
  if (!configured.length) return [];
  const catalog = await listExtraCatalog(db, orgId);
  const offers: CheckoutExtraOffer[] = [];
  for (const c of configured) {
    const item = catalog.find((i) => i.kind === c.kind && i.id === c.id);
    if (!item || !isEligibleExtra(source, item)) continue;
    const regular = item.priceBrl as number;
    offers.push({
      kind: item.kind,
      id: item.id,
      title: item.title,
      priceBrl: extraPrice(regular, c.priceBrl),
      regularPriceBrl: regular,
      imageUrl: item.imageUrl,
      interval: billingInterval(item.paymentType, item.billingCycle),
    });
  }
  return sameCycleExtras(source.interval, offers).slice(0, MAX_CHECKOUT_EXTRAS);
}
