import type { SupabaseClient } from "@supabase/supabase-js";
import { getAppUrl } from "@/lib/app-url";
import { hasFeature } from "@/lib/plans";
import { parseStorePage, type StorePage } from "@/lib/store-page";
import { buildStoreKnowledge, storeAssistantPrompt, type KnowledgeCourse, type KnowledgeProduct } from "@/lib/store-knowledge";
import { newPublicKey } from "@/application/services/web-chat";
import type { WebChatConfig } from "@/application/services/channel-connections";
import { logger } from "@/lib/logger";
import { couponsForAgent, type DiscountRow } from "@/lib/discounts";

/**
 * The AI on a creator's store: what it knows (loaded fresh on every reply, so a new price or course is known at
 * once) and the site chat connection it answers through.
 */

export interface StoreAssistantContext {
  /** Persona and selling rules; used as the system prompt when the company wrote none of its own. */
  prompt: string;
  /** Appended to the company's knowledge base. */
  knowledge: string | null;
}

interface OrgRow {
  id: string;
  slug: string;
  subscription_plan?: string | null;
  feature_overrides?: unknown;
  store_enabled: boolean | null;
  store_page: unknown;
}

/** Null for companies whose plan has no store page or without a published store page. */
export async function loadStoreAssistantContext(db: SupabaseClient, org: OrgRow): Promise<StoreAssistantContext | null> {
  if (!hasFeature(org, "creator_store") || !org.store_enabled) return null;
  const page = parseStorePage(org.store_page);
  if (!page) return null;

  const [{ data: products, error: productsError }, { data: courses, error: coursesError }, { data: coupons }] = await Promise.all([
    db
      .from("digital_products")
      .select("id, title, description, price_brl, payment_type, billing_cycle")
      .eq("organization_id", org.id)
      .eq("active", true)
      .is("archived_at", null)
      .order("created_at", { ascending: true })
      .limit(40),
    db
      .from("courses")
      .select("id, title, description, price_brl, payment_type, course_modules(title, position, published, course_lessons(title, lesson_type, position, published))")
      .eq("organization_id", org.id)
      .eq("active", true)
      .is("archived_at", null)
      .order("created_at", { ascending: true })
      .limit(40),
    db
      .from("store_discounts")
      .select(
        "id, code, percent_off, amount_off_brl, max_uses, uses_count, expires_at, active, applies_to_kind, applies_to_id, stripe_coupon_id, stripe_promo_code_id",
      )
      .eq("organization_id", org.id)
      .eq("active", true)
      .limit(30),
  ]);
  if (productsError || coursesError) {
    // Answer without the catalog rather than not at all; the AI still has the page and its own instructions.
    logger.warn("Store assistant: catalog load failed", { orgId: org.id, error: (productsError ?? coursesError)?.message });
  }

  const storeUrl = `${getAppUrl().replace(/\/+$/, "")}/s/${org.slug}`;
  const knowledge = buildStoreKnowledge({
    page,
    storeUrl,
    products: (products ?? []) as KnowledgeProduct[],
    courses: ((courses ?? []) as CourseRow[]).map(toKnowledgeCourse),
  });
  // Active coupons, with the link that applies each limited one to its item (the AI never invents discounts).
  const targets = new Map<string, { title: string; url: string }>([
    ...((products ?? []) as KnowledgeProduct[]).map((p) => [`product:${p.id}`, { title: p.title, url: `${storeUrl}/p/${p.id}` }] as const),
    ...((courses ?? []) as KnowledgeProduct[]).map((c) => [`course:${c.id}`, { title: c.title, url: `${storeUrl}/c/${c.id}` }] as const),
  ]);
  const couponText = couponsForAgent((coupons ?? []) as DiscountRow[], targets);
  return { prompt: storeAssistantPrompt(page), knowledge: [knowledge, couponText].filter(Boolean).join("\n\n") || null };
}

type LessonRow = { title: string; lesson_type: string | null; position: number | null; published: boolean | null };
type ModuleRow = { title: string; position: number | null; published: boolean | null; course_lessons: LessonRow[] | null };
type CourseRow = KnowledgeProduct & { course_modules: ModuleRow[] | null };

const byPosition = (a: { position: number | null }, b: { position: number | null }) => (a.position ?? 0) - (b.position ?? 0);

/** Only what a buyer would see: published modules and lessons, in order. */
export function toKnowledgeCourse(c: CourseRow): KnowledgeCourse {
  const modules = (c.course_modules ?? [])
    .filter((m) => m.published !== false)
    .sort(byPosition)
    .map((m) => ({
      title: m.title,
      lessons: (m.course_lessons ?? []).filter((l) => l.published !== false).sort(byPosition).map((l) => ({ title: l.title, lesson_type: l.lesson_type })),
    }));
  return { id: c.id, title: c.title, description: c.description, price_brl: c.price_brl, payment_type: c.payment_type, modules };
}

/**
 * Publishing with the AI on: make sure the site chat exists and is active. An existing connection keeps its
 * settings (a company with both products may also use it on its own site); a new one takes the store's name,
 * accent color and greeting.
 */
export async function ensureStoreChatConnection(db: SupabaseClient, orgId: string, page: StorePage): Promise<{ ok: boolean }> {
  const { data: existing, error: readError } = await db
    .from("channel_connections")
    .select("id, status")
    .eq("organization_id", orgId)
    .eq("channel", "web")
    .maybeSingle();
  if (readError) return { ok: false };
  if (existing) {
    if (existing.status === "active") return { ok: true };
    const { error } = await db.from("channel_connections").update({ status: "active", last_error: null }).eq("id", existing.id);
    return { ok: !error };
  }
  const config: WebChatConfig = {
    public_key: newPublicKey(),
    title: page.profile.displayName || null,
    welcome_message: page.assistant.greeting || "Oi! Posso te ajudar com alguma dúvida?",
    primary_color: page.theme.primaryColor,
    position: "right",
    allowed_origins: [],
  };
  const { error } = await db.from("channel_connections").insert({ organization_id: orgId, channel: "web", status: "active", config });
  if (error) logger.error("Store assistant: could not create the site chat", { orgId, error: error.message });
  return { ok: !error };
}
