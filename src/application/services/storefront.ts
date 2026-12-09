import type { SupabaseClient } from "@supabase/supabase-js";
import { parseStoreTheme, type StoreTheme } from "@/lib/store-theme";
import { parseStoreSections, type StoreSections } from "@/lib/store-sections";

/**
 * Read model of a creator's public site (/s/{slug}): the store, its offers (store_blocks resolved against the
 * product or course they sell), and the data of one product or course for its sales page.
 * Everything here is public: never select secrets or buyer data.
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
}

export interface Storefront {
  org: { id: string; slug: string; name: string };
  displayName: string;
  bio: string | null;
  photoUrl: string | null;
  theme: StoreTheme;
  sections: StoreSections;
  offers: StoreOffer[];
  socialLinks: { platform: string; url: string }[];
  banner: {
    id: string;
    text: string;
    link_url: string | null;
    link_product_id: string | null;
    link_course_id: string | null;
    link_label: string | null;
    discount_id: string | null;
  } | null;
  bannerPromoCodeId?: string;
  chatWidgetKey: string | null;
}

export function formatBrl(value: number | null | undefined): string | null {
  if (value == null) return null;
  return new Intl.NumberFormat("pt-BR", { style: "currency", currency: "BRL" }).format(value);
}

type Linked = {
  id: string;
  title: string;
  description: string | null;
  thumbnail_url: string | null;
  price_brl: number | null;
  payment_type: string | null;
  billing_cycle?: string | null;
  active: boolean;
  archived_at?: string | null;
};

function one<T>(v: T | T[] | null | undefined): T | null {
  return Array.isArray(v) ? (v[0] ?? null) : (v ?? null);
}

export async function getStorefront(db: SupabaseClient, slug: string): Promise<Storefront | null> {
  const { data: org } = await db
    .from("organizations")
    .select("id, slug, name, store_enabled, store_display_name, store_bio, store_photo_url, store_theme, store_sections, store_chat_enabled")
    .eq("slug", slug)
    .eq("store_enabled", true)
    .maybeSingle();
  if (!org) return null;

  const now = new Date().toISOString();
  const [{ data: rawBlocks }, { data: socialLinks }, { data: bannerRow }, { data: web }] = await Promise.all([
    db
      .from("store_blocks")
      .select(
        "id, type, title, description, image_url, cta_text, external_url, price_display, price_brl, payment_type, billing_cycle, duration_minutes, link_icon, digital_product_id, course_id, digital_products(id, title, description, thumbnail_url, price_brl, payment_type, billing_cycle, active, archived_at), courses(id, title, description, thumbnail_url, price_brl, payment_type, active, archived_at)",
      )
      .eq("organization_id", org.id)
      .eq("visible", true)
      .order("position", { ascending: true }),
    db.from("store_social_links").select("platform, url").eq("organization_id", org.id).order("position", { ascending: true }),
    db
      .from("store_banners")
      .select("id, text, link_url, link_product_id, link_course_id, link_label, discount_id")
      .eq("organization_id", org.id)
      .eq("active", true)
      .or(`visible_from.is.null,visible_from.lte.${now}`)
      .or(`visible_until.is.null,visible_until.gte.${now}`)
      .maybeSingle(),
    db.from("channel_connections").select("status, config").eq("organization_id", org.id).eq("channel", "web").maybeSingle(),
  ]);

  const offers: StoreOffer[] = [];
  for (const row of rawBlocks ?? []) {
    const { digital_products, courses, ...b } = row as typeof row & { digital_products: unknown; courses: unknown };
    const product = one(digital_products as Linked | Linked[] | null);
    const course = one(courses as Linked | Linked[] | null);
    // A block that sells a paused or archived item disappears from the site.
    if (b.digital_product_id && (!product || !product.active || product.archived_at)) continue;
    if (b.course_id && (!course || course.active === false || course.archived_at)) continue;

    const price = course?.price_brl ?? (product ? product.price_brl : b.price_brl);
    offers.push({
      id: b.id,
      type: b.type,
      title: course?.title ?? product?.title ?? b.title,
      description: course?.description ?? product?.description ?? b.description,
      image_url: course?.thumbnail_url ?? product?.thumbnail_url ?? b.image_url,
      cta_text: b.cta_text,
      external_url: b.external_url,
      price_display: b.price_display || formatBrl(price),
      price_brl: price,
      payment_type: course?.payment_type ?? product?.payment_type ?? b.payment_type,
      billing_cycle: product?.billing_cycle ?? b.billing_cycle,
      duration_minutes: b.duration_minutes,
      link_icon: b.link_icon,
      digital_product_id: b.digital_product_id,
      course_id: b.course_id,
    });
  }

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

  return {
    org: { id: org.id, slug: org.slug, name: org.name },
    displayName: org.store_display_name || org.name,
    bio: org.store_bio,
    photoUrl: org.store_photo_url,
    theme: parseStoreTheme(org.store_theme),
    sections: parseStoreSections(org.store_sections),
    offers,
    socialLinks: socialLinks ?? [],
    banner: bannerRow ?? null,
    bannerPromoCodeId,
    chatWidgetKey: org.store_chat_enabled && web?.status === "active" && webKey ? webKey : null,
  };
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
    .select("id, title, description, thumbnail_url, price_brl, active, archived_at")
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
    modules,
    lessonCount: all.length,
    totalSeconds: all.reduce((s, l) => s + (l.durationSeconds ?? 0), 0),
  };
}
