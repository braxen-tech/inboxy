import type { SupabaseClient } from "@supabase/supabase-js";
import type { StoreTheme } from "@/lib/store-theme";
import type { StoreSections } from "@/lib/store-sections";
import { parseStoreSections } from "@/lib/store-sections";
import {
  legacyToStorePage,
  offerRefs,
  pageToLegacySections,
  parseStorePage,
  type LegacyBlock,
  type StorePage,
} from "@/lib/store-page";
import { hasFeature } from "@/lib/plans";
import { storeBasePath, storePublicUrl } from "@/lib/custom-domain";
import { siteUrl } from "@/lib/site-url";
import {
  resolvePageOffers,
  type CatalogItem,
  type LegacyBlockRow,
  type OfferCatalog,
  type StoreOffer,
} from "@/lib/store-page-offers";

export { formatBrl } from "@/lib/store-page-offers";
export type { StoreOffer } from "@/lib/store-page-offers";

/**
 * Read model of a creator's public site (/s/{slug}): the published page (or the legacy columns for stores that
 * never used the editor), its offers resolved against the catalog, and the data of one product or course for its
 * sales page. Everything here is public: never select secrets or buyer data.
 */

export interface StoreBannerData {
  id: string;
  text: string;
  link_url: string | null;
  link_product_id: string | null;
  link_course_id: string | null;
  link_label: string | null;
  discount_id: string | null;
  /** End of the promotion; the banner counts down to it in its last 7 days. */
  visible_until: string | null;
}

export interface Storefront {
  org: {
    id: string;
    slug: string;
    name: string;
    /** Prefix for links inside the store: "" on the company's own domain, /s/{slug} otherwise. */
    base?: string;
    /** Absolute address of the store's home, for canonical and share links. */
    url?: string;
    /** The company's own domain, when it is active. */
    domain?: string | null;
  };
  page: StorePage;
  /** Cards of each visible offers section (section id → cards). */
  offersBySection: Record<string, StoreOffer[]>;
  displayName: string;
  bio: string | null;
  photoUrl: string | null;
  theme: StoreTheme;
  /** Text sections in the older shape (sales pages). */
  sections: StoreSections;
  /** Every card on the page, in order. */
  offers: StoreOffer[];
  socialLinks: { platform: string; url: string }[];
  banner: StoreBannerData | null;
  bannerPromoCodeId?: string;
  chatWidgetKey: string | null;
  /** How the AI behaves on the store (set in the editor's "IA" tab); null when it is off. */
  assistant?: { autoOpenSeconds: number; sound: boolean; greeting: string } | null;
}

const LEGACY_BLOCK_COLUMNS =
  "id, type, visible, title, description, image_url, cta_text, external_url, price_display, price_brl, payment_type, billing_cycle, duration_minutes, digital_product_id, course_id";
const CATALOG_COLUMNS = "id, title, description, thumbnail_url, price_brl, payment_type, active, archived_at";

type OrgPageRow = {
  id: string;
  name: string;
  store_display_name: string | null;
  store_bio: string | null;
  store_photo_url: string | null;
  store_theme: unknown;
  store_sections: unknown;
  store_page: unknown;
};

/** The published page, or the legacy columns converted (same look) when the creator never published one. */
export async function loadStorePage(db: SupabaseClient, org: OrgPageRow, source: "published" | "draft" = "published"): Promise<StorePage> {
  if (source === "draft") {
    const { data } = await db.from("organizations").select("store_page_draft").eq("id", org.id).maybeSingle();
    const draft = parseStorePage(data?.store_page_draft);
    if (draft) return draft;
  }
  const published = parseStorePage(org.store_page);
  if (published) return withProfileFallback(published, org);

  const [{ data: blocks }, { data: socialLinks }] = await Promise.all([
    db.from("store_blocks").select(LEGACY_BLOCK_COLUMNS).eq("organization_id", org.id).order("position", { ascending: true }),
    db.from("store_social_links").select("platform, url").eq("organization_id", org.id).order("position", { ascending: true }),
  ]);
  return legacyToStorePage({
    theme: org.store_theme,
    displayName: org.store_display_name,
    bio: org.store_bio,
    photoUrl: org.store_photo_url,
    socialLinks: socialLinks ?? [],
    sections: parseStoreSections(org.store_sections),
    blocks: (blocks ?? []) as LegacyBlock[],
  });
}

function withProfileFallback(page: StorePage, org: OrgPageRow): StorePage {
  return page.profile.displayName ? page : { ...page, profile: { ...page.profile, displayName: org.store_display_name || org.name } };
}

/** Loads what the page's offer items point to, one query per kind. */
export async function loadOfferCatalog(db: SupabaseClient, orgId: string, page: StorePage): Promise<OfferCatalog> {
  const refs = offerRefs(page);
  const none = Promise.resolve({ data: [] as unknown[] });
  const [{ data: products }, { data: courses }, { data: blocks }] = await Promise.all([
    refs.productIds.length
      ? db.from("digital_products").select(`${CATALOG_COLUMNS}, billing_cycle`).eq("organization_id", orgId).in("id", refs.productIds)
      : none,
    refs.courseIds.length ? db.from("courses").select(CATALOG_COLUMNS).eq("organization_id", orgId).in("id", refs.courseIds) : none,
    refs.blockIds.length
      ? db
          .from("store_blocks")
          .select("id, title, description, image_url, price_brl, price_display, payment_type, billing_cycle")
          .eq("organization_id", orgId)
          .in("id", refs.blockIds)
      : none,
  ]);
  return {
    products: new Map(((products ?? []) as CatalogItem[]).map((p) => [p.id, p])),
    courses: new Map(((courses ?? []) as CatalogItem[]).map((c) => [c.id, c])),
    blocks: new Map(((blocks ?? []) as LegacyBlockRow[]).map((b) => [b.id, b])),
  };
}

/** Assembles the site data from a page and its resolved offers (also used by the editor preview). */
export function buildStorefront(
  base: Pick<Storefront, "org" | "banner" | "bannerPromoCodeId" | "chatWidgetKey" | "assistant">,
  page: StorePage,
  offersBySection: Record<string, StoreOffer[]>,
): Storefront {
  const offers = page.sections.flatMap((s) => (s.type === "offers" && !s.hidden ? (offersBySection[s.id] ?? []) : []));
  return {
    ...base,
    page,
    offersBySection,
    displayName: page.profile.displayName || base.org.name,
    bio: page.profile.bio || null,
    photoUrl: page.profile.photoUrl,
    theme: page.theme,
    sections: pageToLegacySections(page),
    offers,
    socialLinks: page.profile.socialLinks,
  };
}

/** The store's own domain counts only while it is active and the plan still includes it. */
function storeOrgLinks(org: {
  id: string;
  slug: string;
  name: string;
  subscription_plan?: string | null;
  feature_overrides?: unknown;
  store_domains?: unknown;
}): Storefront["org"] {
  const linked = (Array.isArray(org.store_domains) ? org.store_domains[0] : org.store_domains) as
    | { domain?: string; status?: string }
    | null
    | undefined;
  const domain =
    linked?.status === "active" && linked.domain && hasFeature({ subscription_plan: org.subscription_plan ?? null, feature_overrides: org.feature_overrides }, "custom_domain")
      ? linked.domain
      : null;
  return {
    id: org.id,
    slug: org.slug,
    name: org.name,
    domain,
    base: storeBasePath(org.slug, domain),
    url: storePublicUrl(org.slug, domain, siteUrl()),
  };
}

export async function getStorefront(db: SupabaseClient, slug: string): Promise<Storefront | null> {
  const { data: org } = await db
    .from("organizations")
    .select(
      "id, slug, name, store_enabled, store_display_name, store_bio, store_photo_url, store_theme, store_sections, store_page, store_chat_enabled, subscription_plan, feature_overrides, store_domains(domain, status)",
    )
    .eq("slug", slug)
    .eq("store_enabled", true)
    .maybeSingle();
  if (!org) return null;

  const now = new Date().toISOString();
  const [page, { data: bannerRow }, { data: web }] = await Promise.all([
    loadStorePage(db, org),
    db
      .from("store_banners")
      .select("id, text, link_url, link_product_id, link_course_id, link_label, discount_id, visible_until")
      .eq("organization_id", org.id)
      .eq("active", true)
      .or(`visible_from.is.null,visible_from.lte.${now}`)
      .or(`visible_until.is.null,visible_until.gte.${now}`)
      .maybeSingle(),
    db.from("channel_connections").select("status, config").eq("organization_id", org.id).eq("channel", "web").maybeSingle(),
  ]);
  const catalog = await loadOfferCatalog(db, org.id, page);

  let bannerPromoCodeId: string | undefined;
  if (bannerRow?.discount_id) {
    const { data: discount } = await db
      .from("store_discounts")
      .select("stripe_promo_code_id, active")
      .eq("id", bannerRow.discount_id)
      .maybeSingle();
    if (discount?.active && discount.stripe_promo_code_id) bannerPromoCodeId = discount.stripe_promo_code_id;
  }

  const webKey = (web?.config as { public_key?: string } | null)?.public_key ?? null;
  const chatOn = (page.assistant.enabled || !!org.store_chat_enabled) && web?.status === "active" && !!webKey;
  return buildStorefront(
    {
      org: storeOrgLinks(org),
      banner: bannerRow ?? null,
      bannerPromoCodeId,
      chatWidgetKey: chatOn ? webKey : null,
      assistant: chatOn
        ? { autoOpenSeconds: page.assistant.autoOpenSeconds, sound: page.assistant.sound, greeting: page.assistant.greeting }
        : null,
    },
    page,
    resolvePageOffers(page, catalog),
  );
}

export interface ProductPage {
  id: string;
  title: string;
  description: string | null;
  imageUrl: string | null;
  priceBrl: number;
  paymentType: string;
  billingCycle: string | null;
  fileName: string | null;
  fileSizeBytes: number | null;
}

export async function getStoreProduct(db: SupabaseClient, orgId: string, productId: string): Promise<ProductPage | null> {
  const { data } = await db
    .from("digital_products")
    .select("id, title, description, thumbnail_url, price_brl, payment_type, billing_cycle, file_name, file_size_bytes, active, archived_at")
    .eq("id", productId)
    .eq("organization_id", orgId)
    .maybeSingle();
  if (!data || !data.active || data.archived_at || !data.price_brl) return null;
  return {
    id: data.id,
    title: data.title,
    description: data.description,
    imageUrl: data.thumbnail_url,
    priceBrl: Number(data.price_brl),
    paymentType: data.payment_type,
    billingCycle: data.billing_cycle,
    fileName: data.file_name,
    fileSizeBytes: data.file_size_bytes,
  };
}

export interface CoursePage {
  id: string;
  title: string;
  description: string | null;
  imageUrl: string | null;
  priceBrl: number;
  paymentType: string;
  modules: {
    id: string;
    title: string;
    lessons: {
      id: string;
      title: string;
      durationSeconds: number | null;
      isPreview: boolean;
      type: string;
      previewPlaybackId: string | null;
    }[];
  }[];
  lessonCount: number;
  totalSeconds: number;
}

export async function getStoreCourse(db: SupabaseClient, orgId: string, courseId: string): Promise<CoursePage | null> {
  const { data: course } = await db
    .from("courses")
    .select("id, title, description, thumbnail_url, price_brl, payment_type, active, archived_at")
    .eq("id", courseId)
    .eq("organization_id", orgId)
    .maybeSingle();
  if (!course || course.active === false || course.archived_at || !course.price_brl) return null;

  const { data: mods } = await db
    .from("course_modules")
    .select("id, title, position, published, course_lessons(id, title, position, published, is_preview, duration_seconds, lesson_type, mux_playback_id)")
    .eq("course_id", courseId)
    .eq("published", true)
    .order("position", { ascending: true });

  type L = { id: string; title: string; position: number; published: boolean; is_preview: boolean; duration_seconds: number | null; lesson_type: string | null; mux_playback_id: string | null };
  const modules = (mods ?? []).map((m) => {
    const lessons = ((m.course_lessons ?? []) as L[])
      .filter((l) => l.published)
      .sort((a, b) => a.position - b.position)
      .map((l) => ({
        id: l.id,
        title: l.title,
        durationSeconds: l.duration_seconds,
        isPreview: !!l.is_preview,
        type: l.lesson_type ?? "video",
        // Only free preview lessons expose a playback id on the public page.
        previewPlaybackId: l.is_preview ? l.mux_playback_id : null,
      }));
    return { id: m.id as string, title: m.title as string, lessons };
  });

  const all = modules.flatMap((m) => m.lessons);
  return {
    id: course.id,
    title: course.title,
    description: course.description,
    imageUrl: course.thumbnail_url,
    priceBrl: Number(course.price_brl),
    paymentType: (course.payment_type as string | null) ?? "one_time",
    modules,
    lessonCount: all.length,
    totalSeconds: all.reduce((s, l) => s + (l.durationSeconds ?? 0), 0),
  };
}
