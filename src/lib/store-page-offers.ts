import type { OfferItem, StorePage } from "@/lib/store-page";

/**
 * Turns the offer items of a page into the cards the site shows, using the catalog for title, image and price
 * (the price is always the catalog's). Pure, so the server (public site) and the editor preview share it.
 */

export interface StoreOffer {
  id: string;
  type: "product" | "booking" | "link" | "course";
  title: string | null;
  description: string | null;
  image_url: string | null;
  cta_text: string;
  external_url: string | null;
  price_display: string | null;
  price_brl: number | null;
  payment_type: string | null;
  billing_cycle: string | null;
  duration_minutes: number | null;
  link_icon: string | null;
  digital_product_id: string | null;
  course_id: string | null;
  highlight?: boolean;
}

export interface CatalogItem {
  id: string;
  title: string;
  description: string | null;
  thumbnail_url: string | null;
  price_brl: number | null;
  payment_type: string | null;
  billing_cycle?: string | null;
  active: boolean | null;
  archived_at?: string | null;
}

export interface LegacyBlockRow {
  id: string;
  title: string | null;
  description: string | null;
  image_url: string | null;
  price_brl: number | null;
  price_display: string | null;
  payment_type: string | null;
  billing_cycle: string | null;
}

export interface OfferCatalog {
  products: Map<string, CatalogItem>;
  courses: Map<string, CatalogItem>;
  blocks: Map<string, LegacyBlockRow>;
}

export function formatBrl(value: number | null | undefined): string | null {
  if (value == null) return null;
  return new Intl.NumberFormat("pt-BR", { style: "currency", currency: "BRL" }).format(value);
}

const isLive = (c: CatalogItem | undefined): c is CatalogItem => !!c && c.active !== false && !c.archived_at;

/** One card, or null when the item points to something paused, archived or deleted (it disappears from the site). */
export function resolveOfferItem(item: OfferItem, catalog: OfferCatalog): StoreOffer | null {
  const common = {
    cta_text: item.ctaText,
    duration_minutes: item.durationMinutes,
    link_icon: null,
    highlight: item.highlight,
  };
  switch (item.kind) {
    case "product": {
      const p = item.refId ? catalog.products.get(item.refId) : undefined;
      if (!isLive(p)) return null;
      return {
        ...common,
        id: item.id,
        type: "product",
        title: p.title,
        description: p.description,
        image_url: p.thumbnail_url,
        external_url: null,
        price_display: formatBrl(p.price_brl),
        price_brl: p.price_brl,
        payment_type: p.payment_type,
        billing_cycle: p.billing_cycle ?? null,
        digital_product_id: p.id,
        course_id: null,
      };
    }
    case "course": {
      const c = item.refId ? catalog.courses.get(item.refId) : undefined;
      if (!isLive(c)) return null;
      return {
        ...common,
        id: item.id,
        type: "course",
        title: c.title,
        description: c.description,
        image_url: c.thumbnail_url,
        external_url: null,
        price_display: formatBrl(c.price_brl),
        price_brl: c.price_brl,
        payment_type: c.payment_type,
        billing_cycle: null,
        digital_product_id: null,
        course_id: c.id,
      };
    }
    case "legacy_block": {
      const b = item.refId ? catalog.blocks.get(item.refId) : undefined;
      if (!b) return null;
      return {
        ...common,
        // The block id is what the checkout buys (s/[slug]/actions.ts).
        id: b.id,
        type: "product",
        title: b.title,
        description: b.description,
        image_url: b.image_url,
        external_url: null,
        price_display: b.price_display || formatBrl(b.price_brl),
        price_brl: b.price_brl,
        payment_type: b.payment_type,
        billing_cycle: b.billing_cycle,
        digital_product_id: null,
        course_id: null,
      };
    }
    case "booking":
    case "link":
      if (!item.title) return null;
      return {
        ...common,
        id: item.id,
        type: item.kind,
        title: item.title,
        description: item.description || null,
        image_url: item.imageUrl,
        external_url: item.url || null,
        price_display: item.priceDisplay || null,
        price_brl: null,
        payment_type: null,
        billing_cycle: null,
        digital_product_id: null,
        course_id: null,
      };
  }
}

/** Cards per offers section (section id → cards), skipping hidden sections. */
export function resolvePageOffers(page: StorePage, catalog: OfferCatalog): Record<string, StoreOffer[]> {
  const out: Record<string, StoreOffer[]> = {};
  for (const s of page.sections) {
    if (s.type !== "offers" || s.hidden) continue;
    out[s.id] = s.props.items.map((i) => resolveOfferItem(i, catalog)).filter((o): o is StoreOffer => o !== null);
  }
  return out;
}
